import os
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

import psycopg
import pytest

# the tests wipe their database, so they only run on one with "test" in its name
url = os.environ.get("TEST_DATABASE_URL", "")
if "test" not in urlsplit(url).path:
    pytest.exit("Set TEST_DATABASE_URL to an empty database with 'test' in its name.", 1)

os.environ["DATABASE_URL"] = url
os.environ["API_DOCS"] = "false"
os.environ["COOKIE_SECURE"] = "true"
# a pretend bucket, so nothing here reaches amazon
os.environ.update(S3_BUCKET="atlas-test-files", S3_REGION="us-east-2", S3_KEY_ID="test", S3_SECRET_KEY="test")

from fastapi.testclient import TestClient  # noqa: E402

from app.db import get_connection  # noqa: E402
from app.main import app  # noqa: E402
from app.security import hash_password  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
EMAIL = "test@example.com"
PASSWORD = "a long test password"
PASSWORD_HASH = hash_password(PASSWORD)


@pytest.fixture(autouse=True)
def fresh_database():
    with psycopg.connect(url) as conn:
        conn.execute("DROP TABLE IF EXISTS sessions, users, settings, news_articles, news_marks, news_checks")
    for name in ("server/db/schema.sql", "server/db/auth.sql", "server/db/extras.sql",
                 "functions/run_all.sql", "server/db/seed.sql"):
        subprocess.run(["psql", url, "-q", "-v", "ON_ERROR_STOP=1", "-f", ROOT / name],
                       check=True, capture_output=True)
    with get_connection() as conn:
        conn.execute("SELECT users_create(%s, 'Test', %s)", (EMAIL, PASSWORD_HASH))


@pytest.fixture
def visitor():
    """A browser that isn't signed in."""
    return TestClient(app, base_url="https://testserver")


@pytest.fixture
def user(visitor):
    """A browser that is signed in."""
    response = visitor.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD})
    assert response.status_code == 204
    return visitor
