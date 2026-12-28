import logging
import os

import psycopg
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.db import get_connection
from app.routes import activity, auth, clients, contacts, documents, followups, news, projects, search, settings, tasks
from app.security import SIGNED_IN

logger = logging.getLogger("atlas")

# the /docs page lists every route, so it's off unless asked for
docs_on = os.environ.get("API_DOCS", "").lower() == "true"

app = FastAPI(
    title="Atlas API",
    docs_url="/docs" if docs_on else None,
    redoc_url=None,
    openapi_url="/openapi.json" if docs_on else None,
)

app.include_router(auth.router)

# everything below needs a signed-in user
for page in (clients, contacts, projects, tasks, followups, documents, activity, search, settings, news):
    app.include_router(page.router, dependencies=SIGNED_IN)


@app.middleware("http")
async def no_caching(request: Request, call_next):
    # client data shouldn't stay in the browser's cache after signing out
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(psycopg.OperationalError)
def database_down(request: Request, error: psycopg.OperationalError):
    logger.error("database error on %s: %s", request.url.path, error)
    return JSONResponse(status_code=503, content={"detail": "The database is unavailable. Try again later."})


@app.exception_handler(psycopg.errors.RaiseException)
def refused_by_database(request: Request, error: psycopg.errors.RaiseException):
    # the RAISE EXCEPTION checks in functions/*.sql, written for people to read
    return JSONResponse(status_code=400, content={"detail": error.diag.message_primary})


@app.exception_handler(psycopg.errors.ForeignKeyViolation)
def missing_record(request: Request, error: psycopg.errors.ForeignKeyViolation):
    return JSONResponse(status_code=400, content={"detail": "That client or contact no longer exists."})


@app.exception_handler(psycopg.errors.UndefinedTable)
@app.exception_handler(psycopg.errors.UndefinedFunction)
def database_outdated(request: Request, error: psycopg.Error):
    logger.error("database is missing something on %s: %s", request.url.path, error)
    return JSONResponse(status_code=503, content={"detail": "The database needs an update. See the README."})


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/health/db", dependencies=SIGNED_IN)
def health_db():
    with get_connection() as conn:
        conn.execute("SELECT 1")
    return {"database": "ok"}
