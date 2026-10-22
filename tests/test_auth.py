"""Sign-in, route protection and password reset by emailed code."""

import re

import pytest

from api import auth, settings

USER = settings.DEFAULT_USERNAME


@pytest.fixture(scope="module", autouse=True)
def restore_default_password():
    """The reset test changes the password; put the default back for the other test files."""
    yield
    auth.store.set_password(USER, settings.DEFAULT_PASSWORD)


def _last_code() -> str:
    """Read the code from the newest email in the outbox, as a user would read their inbox."""
    emails = sorted((settings.AUTH_DIR / "outbox").glob("*.eml"))
    return re.search(r"reset code is: (\d{6})", emails[-1].read_text(encoding="utf-8", errors="ignore")).group(1)


def test_data_routes_require_sign_in(anonymous):
    assert anonymous.get("/api/summary").status_code == 401
    assert anonymous.get("/api/prospects", headers={"Authorization": "Bearer forged.token"}).status_code == 401


def test_login(anonymous):
    assert anonymous.post("/api/auth/login", json={"username": USER, "password": "wrong"}).status_code == 401
    body = anonymous.post("/api/auth/login", json={"username": USER, "password": settings.DEFAULT_PASSWORD}).json()
    me = anonymous.get("/api/auth/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200 and me.json()["username"] == USER


def test_password_reset_flow(anonymous):
    old_token = anonymous.post("/api/auth/login", json={
        "username": USER, "password": settings.DEFAULT_PASSWORD}).json()["token"]

    # Unknown accounts get the same answer (no account enumeration).
    unknown = anonymous.post("/api/auth/forgot", json={"identifier": "nobody"}).json()
    sent = anonymous.post("/api/auth/forgot", json={"identifier": settings.DEFAULT_EMAIL})
    assert sent.status_code == 200 and sent.json()["message"] == unknown["message"]
    assert anonymous.post("/api/auth/forgot", json={"identifier": USER}).status_code == 429  # cooldown

    code = _last_code()
    wrong = "000000" if code != "000000" else "111111"
    bad = anonymous.post("/api/auth/reset", json={"identifier": USER, "code": wrong, "new_password": "NewPass2026"})
    assert bad.status_code == 400
    weak = anonymous.post("/api/auth/reset", json={"identifier": USER, "code": code, "new_password": "short"})
    assert weak.status_code == 400

    done = anonymous.post("/api/auth/reset", json={"identifier": USER, "code": code, "new_password": "NewPass2026"})
    assert done.status_code == 200
    # The code works once, old sessions are signed out, and the new password is active.
    assert anonymous.post("/api/auth/reset", json={"identifier": USER, "code": code,
                                                   "new_password": "Another2026"}).status_code == 400
    assert anonymous.get("/api/auth/me", headers={"Authorization": f"Bearer {old_token}"}).status_code == 401
    assert anonymous.post("/api/auth/login", json={"username": USER, "password": "NewPass2026"}).status_code == 200
    assert anonymous.post("/api/auth/login", json={"username": USER,
                                                   "password": settings.DEFAULT_PASSWORD}).status_code == 401
