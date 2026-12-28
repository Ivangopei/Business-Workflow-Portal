from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.db import get_connection
from app.security import (
    COOKIE_NAME, COOKIE_SECURE, DUMMY_HASH, MAX_PASSWORD_LENGTH,
    check_password, current_user, hash_token, new_token, same_site_only,
)

router = APIRouter(prefix="/api/auth", tags=["auth"], dependencies=[Depends(same_site_only)])


class LoginInput(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


@router.post("/login", status_code=204)
def login(form: LoginInput, response: Response):
    # counts the try. no row means unknown email or too many tries
    with get_connection() as conn:
        user = conn.execute("SELECT * FROM users_start_login(%s)", (form.email,)).fetchone()

    password_ok = check_password(form.password, user["password_hash"] if user else DUMMY_HASH)

    if user is None or not password_ok:
        # one message for every case, so it doesn't reveal who has an account
        raise HTTPException(
            status_code=401,
            detail="Wrong email or password. After several tries, wait a few minutes.",
        )

    token = new_token()
    with get_connection() as conn:
        expires_at = conn.execute(
            "SELECT sessions_create(%s, %s) AS expires_at", (user["user_id"], hash_token(token))
        ).fetchone()["expires_at"]

    response.set_cookie(
        COOKIE_NAME, token, expires=expires_at.astimezone(timezone.utc),
        httponly=True, secure=COOKIE_SECURE, samesite="lax", path="/",
    )


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        with get_connection() as conn:
            conn.execute("SELECT sessions_delete(%s)", (hash_token(token),))

    response.delete_cookie(
        COOKIE_NAME, httponly=True, secure=COOKIE_SECURE, samesite="lax", path="/"
    )


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return {"name": user["name"], "email": user["email"]}


class ProfileInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)


@router.put("/me")
def update_me(form: ProfileInput, user: dict = Depends(current_user)):
    with get_connection() as conn:
        conn.execute("SELECT users_set_name(%s, %s)", (user["id"], form.name.strip()))
    return {"name": form.name.strip(), "email": user["email"]}
