"""Authentication: one account, signed session tokens, and password reset by emailed code.

- Passwords are hashed with scrypt and a random salt (users.json never holds a password).
- Session tokens are signed with HMAC-SHA256 and carry the password version, so a
  password reset signs out every existing session.
- Reset codes are 6 random digits, stored hashed, valid 10 minutes, usable once, with a
  limited number of attempts.
"""

import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import threading
import time

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field

from api import settings
from api.mailer import delivery_mode, send_email

logger = logging.getLogger("uvicorn.error")
router = APIRouter(prefix="/api/auth", tags=["auth"])

GENERIC_FORGOT = "If this account exists, a reset code has been sent to its email address."
INVALID_CODE = "The code is invalid or has expired."


# ------------------------------------------------------------------ passwords
def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt_hex, digest_hex = stored.split("$")
    except ValueError:
        return False
    candidate = hash_password(password, bytes.fromhex(salt_hex)).split("$")[2]
    return hmac.compare_digest(candidate, digest_hex)


def password_problem(password: str) -> str | None:
    if len(password) < 8:
        return "The password must contain at least 8 characters."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        return "The password must contain at least one letter and one digit."
    return None


# ------------------------------------------------------------------ account file
class UserStore:
    def __init__(self):
        self._lock = threading.Lock()
        self.path = settings.AUTH_DIR / "users.json"
        settings.AUTH_DIR.mkdir(parents=True, exist_ok=True)
        secret_path = settings.AUTH_DIR / "secret.key"
        if not secret_path.exists():
            secret_path.write_text(secrets.token_hex(32))
        self.secret = bytes.fromhex(secret_path.read_text().strip())
        self._ensure_default_user()

    def _ensure_default_user(self) -> None:
        users = self._read()
        if not users:
            users = {settings.DEFAULT_USERNAME: {
                "username": settings.DEFAULT_USERNAME,
                "name": settings.DEFAULT_NAME,
                "email": settings.DEFAULT_EMAIL,
                "password": hash_password(settings.DEFAULT_PASSWORD),
                "password_version": 1,
            }}
        else:  # the email can be changed later from .env without resetting the password
            for user in users.values():
                user["email"] = settings.DEFAULT_EMAIL
        self._write(users)

    def _read(self) -> dict:
        return json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else {}

    def _write(self, users: dict) -> None:
        self.path.write_text(json.dumps(users, indent=2), encoding="utf-8")

    def find(self, identifier: str) -> dict | None:
        """Look a user up by username or email (case-insensitive)."""
        key = identifier.strip().lower()
        for user in self._read().values():
            if key in (user["username"].lower(), user["email"].lower()):
                return user
        return None

    def get(self, username: str) -> dict | None:
        return self._read().get(username)

    def set_password(self, username: str, password: str) -> None:
        with self._lock:
            users = self._read()
            users[username]["password"] = hash_password(password)
            users[username]["password_version"] += 1
            self._write(users)


# ------------------------------------------------------------------ tokens
def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def issue_token(store: UserStore, user: dict) -> str:
    payload = {"sub": user["username"], "ver": user["password_version"],
               "exp": int(time.time()) + settings.SESSION_HOURS * 3600}
    body = _b64(json.dumps(payload).encode())
    signature = _b64(hmac.new(store.secret, body.encode(), hashlib.sha256).digest())
    return f"{body}.{signature}"


def read_token(store: UserStore, token: str) -> dict | None:
    try:
        body, signature = token.split(".")
        expected = _b64(hmac.new(store.secret, body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        payload = json.loads(_unb64(body))
    except (ValueError, json.JSONDecodeError):
        return None
    user = store.get(payload.get("sub", ""))
    if not user or payload.get("exp", 0) < time.time() or payload.get("ver") != user["password_version"]:
        return None
    return user


def public(user: dict) -> dict:
    return {"username": user["username"], "name": user["name"], "email": user["email"]}


# ------------------------------------------------------------------ state
store: UserStore | None = None
_failures: dict[str, tuple[int, float]] = {}      # username -> (failed attempts, lock end)
_codes: dict[str, dict] = {}                       # username -> pending reset code


def init_auth() -> None:
    global store
    store = UserStore()


def require_user(authorization: str | None = Header(default=None)) -> dict:
    """Dependency for protected routes: expects `Authorization: Bearer <token>`."""
    token = (authorization or "").removeprefix("Bearer ").strip()
    user = read_token(store, token) if token else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in again.",
                            headers={"WWW-Authenticate": "Bearer"})
    return user


# ------------------------------------------------------------------ routes
class LoginRequest(BaseModel):
    username: str
    password: str


class ForgotRequest(BaseModel):
    identifier: str = Field(description="Username or email address")


class ResetRequest(BaseModel):
    identifier: str
    code: str
    new_password: str


@router.post("/login")
def login(body: LoginRequest):
    key = body.username.strip().lower()
    count, locked_until = _failures.get(key, (0, 0.0))
    if locked_until > time.time():
        wait = int(locked_until - time.time()) + 1
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f"Too many attempts. Try again in {wait} s.")

    user = store.find(body.username)
    if user is None or not verify_password(body.password, user["password"]):
        count += 1
        lock = time.time() + settings.LOGIN_LOCK_SECONDS if count >= settings.LOGIN_MAX_FAILURES else 0.0
        _failures[key] = (0 if lock else count, lock)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect username or password.")

    _failures.pop(key, None)
    return {"token": issue_token(store, user), "user": public(user)}


@router.get("/me")
def me(user: dict = Depends(require_user)):
    return public(user)


@router.post("/forgot")
def forgot(body: ForgotRequest):
    user = store.find(body.identifier)
    response = {"message": GENERIC_FORGOT, "delivery": delivery_mode(),
                "expires_in_minutes": settings.RESET_CODE_MINUTES}
    if user is None:
        return response

    pending = _codes.get(user["username"])
    if pending and time.time() - pending["sent_at"] < settings.RESET_COOLDOWN_SECONDS:
        wait = int(settings.RESET_COOLDOWN_SECONDS - (time.time() - pending["sent_at"])) + 1
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f"Please wait {wait} s before requesting a new code.")

    code = f"{secrets.randbelow(10**6):06d}"
    salt = secrets.token_hex(8)
    _codes[user["username"]] = {
        "hash": hashlib.sha256(f"{salt}{code}".encode()).hexdigest(), "salt": salt,
        "expires": time.time() + settings.RESET_CODE_MINUTES * 60, "attempts": 0, "sent_at": time.time(),
    }
    text = (f"Hello {user['name']},\n\nYour Prospect Radar password reset code is: {code}\n\n"
            f"It expires in {settings.RESET_CODE_MINUTES} minutes and can be used once. "
            "If you did not ask for it, you can ignore this email.\n")
    html = (f"<div style='font-family:Arial,sans-serif;max-width:480px'>"
            f"<h2 style='color:#14161b'>Prospect Radar</h2><p>Hello {user['name']},</p>"
            f"<p>Your password reset code is:</p>"
            f"<p style='font-size:32px;font-weight:700;letter-spacing:8px;color:#e30613'>{code}</p>"
            f"<p>It expires in {settings.RESET_CODE_MINUTES} minutes and can be used once.</p>"
            f"<p style='color:#737985'>If you did not ask for it, you can ignore this email.</p></div>")
    try:
        response["delivery"] = send_email(user["email"], "Your Prospect Radar reset code", text, html)
    except Exception:  # noqa: BLE001 - SMTP errors vary; never leak details to the client
        _codes.pop(user["username"], None)
        logger.exception("Could not send the reset email")
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "The email could not be sent. Check the SMTP settings.")
    if response["delivery"] == "outbox":
        line = "=" * 60
        print(f"\n{line}\n  PASSWORD RESET CODE for {user['username']}:   {code}\n"
              f"  valid {settings.RESET_CODE_MINUTES} minutes (email delivery not configured)\n{line}\n", flush=True)
    return response


@router.post("/reset")
def reset(body: ResetRequest):
    user = store.find(body.identifier)
    pending = _codes.get(user["username"]) if user else None
    if pending is None or pending["expires"] < time.time():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, INVALID_CODE)

    pending["attempts"] += 1
    candidate = hashlib.sha256(f"{pending['salt']}{body.code.strip()}".encode()).hexdigest()
    if not hmac.compare_digest(candidate, pending["hash"]):
        if pending["attempts"] >= settings.RESET_MAX_ATTEMPTS:
            _codes.pop(user["username"], None)
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Too many wrong codes. Request a new one.")
        left = settings.RESET_MAX_ATTEMPTS - pending["attempts"]
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"{INVALID_CODE} {left} attempt(s) left.")

    problem = password_problem(body.new_password)
    if problem:
        pending["attempts"] -= 1  # a weak password is not a wrong code
        raise HTTPException(status.HTTP_400_BAD_REQUEST, problem)

    store.set_password(user["username"], body.new_password)
    _codes.pop(user["username"], None)
    _failures.pop(user["username"].lower(), None)
    return {"message": "Your password has been updated. You can now sign in."}
