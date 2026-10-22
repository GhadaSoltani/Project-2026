"""Authentication and email settings, read from the environment or from a `.env` file.

Copy `.env.example` to `.env` to change the account or to enable real email delivery.
"""

import os
from pathlib import Path

from prospect.config import ROOT


def _load_dotenv(path: Path) -> None:
    """Minimal .env reader: KEY=value lines; real environment variables take precedence."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("'\""))


_load_dotenv(ROOT / ".env")

# Account created on first start (stored hashed in AUTH_DIR/users.json).
AUTH_DIR = Path(os.environ.get("AUTH_DIR", ROOT / "data" / "auth"))
DEFAULT_USERNAME = os.environ.get("AUTH_USERNAME", "prospect.admin")
DEFAULT_PASSWORD = os.environ.get("AUTH_PASSWORD", "Radar@2026!")
DEFAULT_EMAIL = os.environ.get("AUTH_EMAIL", "admin@prospect-radar.local")
DEFAULT_NAME = os.environ.get("AUTH_NAME", "Sales Manager")

SESSION_HOURS = 12
LOGIN_MAX_FAILURES = 5          # failed logins before a temporary lock
LOGIN_LOCK_SECONDS = 60
RESET_CODE_MINUTES = 10
RESET_MAX_ATTEMPTS = 5
RESET_COOLDOWN_SECONDS = 60     # minimum delay between two codes

# Email delivery. Without SMTP_HOST, emails are written to AUTH_DIR/outbox instead.
SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
SMTP_FROM = os.environ.get("SMTP_FROM", SMTP_USER or "no-reply@prospect-radar.local")
