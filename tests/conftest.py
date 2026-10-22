"""Test setup: a throw-away account folder and no real email delivery."""

import os
import tempfile

# Must run before api.settings is imported.
os.environ["AUTH_DIR"] = tempfile.mkdtemp(prefix="prospect-auth-")
os.environ["SMTP_HOST"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from api import settings  # noqa: E402
from api.main import app  # noqa: E402


@pytest.fixture(scope="module")
def anonymous():
    with TestClient(app) as client:
        yield client


@pytest.fixture(scope="module")
def client(anonymous):
    """A client signed in with the default account."""
    token = anonymous.post("/api/auth/login", json={
        "username": settings.DEFAULT_USERNAME, "password": settings.DEFAULT_PASSWORD}).json()["token"]
    anonymous.headers["Authorization"] = f"Bearer {token}"
    yield anonymous
    anonymous.headers.pop("Authorization", None)
