import hashlib
import os
import secrets
from urllib.parse import urlsplit

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request

from app.db import current_user_name, get_connection

COOKIE_NAME = "atlas_session"
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "true").lower() != "false"
MIN_PASSWORD_LENGTH = 15
MAX_PASSWORD_LENGTH = 200  # a huge password would keep the server busy hashing

hasher = PasswordHasher()  # argon2id


def hash_password(password: str) -> str:
    return hasher.hash(password)


# checked when the email is unknown, so both cases take the same time
DUMMY_HASH = hash_password(secrets.token_urlsafe(32))


def check_password(password: str, password_hash: str) -> bool:
    try:
        return hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def new_token() -> str:
    return secrets.token_urlsafe(32)  # 256 random bits


def hash_token(token: str) -> str:
    # the database only keeps this hash, so a leaked table can't be used to sign in
    return hashlib.sha256(token.encode()).hexdigest()


def current_user(request: Request) -> dict:
    """Returns the signed-in user, or stops the request with a 401."""
    token = request.cookies.get(COOKIE_NAME)
    user = None

    if token:
        with get_connection() as conn:
            user = conn.execute(
                "SELECT * FROM sessions_get_user(%s)", (hash_token(token),)
            ).fetchone()

    if user is None:
        raise HTTPException(status_code=401, detail="Please sign in")

    return user


def same_site_only(request: Request):
    """Refuses changes that another website sends using someone's cookie."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return

    site = request.headers.get("sec-fetch-site")
    origin = request.headers.get("origin")

    if site is not None:
        allowed = site in ("same-origin", "none")
    elif origin is not None:  # older browsers
        allowed = urlsplit(origin).netloc == request.headers.get("host")
    else:
        allowed = True  # not a browser, so there is no cookie to abuse

    if not allowed:
        raise HTTPException(status_code=403, detail="Request came from another site")


async def remember_user(user: dict = Depends(current_user)):
    """Lets the activity history show who made a change."""
    current_user_name.set(user["name"])


# every route with client data uses these two checks
SIGNED_IN = [Depends(same_site_only), Depends(remember_user)]
