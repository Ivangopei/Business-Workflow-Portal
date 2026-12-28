from conftest import EMAIL, PASSWORD

from app.db import get_connection
from app.main import app
from app.security import COOKIE_NAME

OPEN_ROUTES = {"/api/health", "/api/auth/login", "/api/auth/logout"}


def login(browser, email=EMAIL, password=PASSWORD, **options):
    return browser.post("/api/auth/login", json={"email": email, "password": password}, **options)


def run_sql(query):
    with get_connection() as conn:
        conn.execute(query)


def test_every_other_route_needs_a_login(visitor):
    checked = 0
    for path, methods in app.openapi()["paths"].items():
        if path in OPEN_ROUTES:
            continue
        for method in methods:
            url = path.replace("{", "").replace("}", "")
            response = visitor.request(method, url)
            assert response.status_code == 401, f"{method} {path} is open"
            checked += 1
    assert checked > 15


def test_docs_are_off(visitor):
    assert visitor.get("/docs").status_code == 404
    assert visitor.get("/openapi.json").status_code == 404


def test_login_sets_a_safe_cookie(visitor):
    response = login(visitor, email=EMAIL.upper())
    cookie = response.headers["set-cookie"]
    assert response.status_code == 204
    assert "HttpOnly" in cookie and "Secure" in cookie and "SameSite=lax" in cookie
    assert visitor.get("/api/auth/me").json() == {"name": "Test", "email": EMAIL}


def test_wrong_password_and_unknown_email_look_the_same(visitor):
    wrong = login(visitor, password="not the password")
    unknown = login(visitor, email="nobody@example.com")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_sixth_quick_try_has_to_wait(visitor):
    for _ in range(5):
        login(visitor, password="not the password")
    assert login(visitor).status_code == 401  # even with the right password

    run_sql("UPDATE users SET locked_until = now()")
    assert login(visitor).status_code == 204


def test_logout_ends_the_session(user):
    token = user.cookies[COOKIE_NAME]
    assert user.post("/api/auth/logout").status_code == 204

    # the old cookie doesn't work any more, even if someone kept a copy
    user.cookies.set(COOKIE_NAME, token)
    assert user.get("/api/clients").status_code == 401


def test_expired_session(user):
    assert user.get("/api/clients").status_code == 200
    run_sql("UPDATE sessions SET expires_at = now()")
    assert user.get("/api/clients").status_code == 401


def test_new_password_signs_everyone_out(user):
    run_sql(f"SELECT users_set_password('{EMAIL}', 'x')")
    assert user.get("/api/clients").status_code == 401


def test_other_sites_cannot_change_data(user):
    for headers in ({"sec-fetch-site": "cross-site"}, {"origin": "https://evil.example"}):
        assert user.delete("/api/clients/1", headers=headers).status_code == 403
        assert login(user, headers=headers).status_code == 403
    assert user.delete("/api/clients/1", headers={"sec-fetch-site": "same-origin"}).status_code == 204
