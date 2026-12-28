import logging
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException as BadAnswer
from xml.etree.ElementTree import ParseError

from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from app.db import get_connection
from app.news_sources import SOURCES, fetch_source
from app.security import current_user

router = APIRouter(prefix="/api/news", tags=["news"])
logger = logging.getLogger("atlas")

# how old a source's last check has to be before it's asked again
WAIT_MINUTES = 60
WAIT_MINUTES_BUTTON = 5  # for the "Check now" button


@router.get("")
def list_news(user: dict = Depends(current_user)):
    with get_connection() as conn:
        articles = conn.execute("SELECT * FROM news_list(%s)", (user["id"],)).fetchall()
        checks = {row["source"]: row for row in conn.execute("SELECT * FROM news_checks_list()")}

    sources = [
        {
            "key": key, "name": source["name"], "group": source["group"], "url": source["home"],
            "checked_at": checks[key]["checked_at"] if key in checks else None,
            "worked": checks[key]["worked"] if key in checks else True,
        }
        for key, source in SOURCES.items()
    ]
    return {"articles": articles, "sources": sources}


def try_source(key: str) -> list[dict] | None:
    try:
        return fetch_source(key)
    except (OSError, ValueError, KeyError, ParseError, BadAnswer) as error:
        # one site being down shouldn't stop the others. its older articles stay.
        logger.warning("could not load news from %s: %s", key, error)
        return None


@router.post("/refresh")
def refresh_news(now: bool = False):
    """Looks for new articles. The page calls this when it opens."""
    with get_connection() as conn:
        # marks them as checked right away, so two people don't both ask
        due = [row["source"] for row in conn.execute(
            "SELECT * FROM news_start_check(%s, %s)", (list(SOURCES), WAIT_MINUTES_BUTTON if now else WAIT_MINUTES)
        )]
    if not due:
        return {"added": 0}

    with ThreadPoolExecutor(max_workers=len(due)) as pool:
        results = list(pool.map(try_source, due))

    added = 0
    with get_connection() as conn:
        for key, articles in zip(due, results):
            added += conn.execute(
                "SELECT news_save(%s, %s) AS added", (key, None if articles is None else Jsonb(articles))
            ).fetchone()["added"]
    return {"added": added}


class MarksInput(BaseModel):
    is_read: bool
    is_saved: bool
    is_hidden: bool


@router.put("/{article_id}/marks", status_code=204)
def mark_article(article_id: int, marks: MarksInput, user: dict = Depends(current_user)):
    with get_connection() as conn:
        found = conn.execute(
            "SELECT news_mark(%s, %s, %s, %s, %s) AS found",
            (user["id"], article_id, marks.is_read, marks.is_saved, marks.is_hidden),
        ).fetchone()["found"]

    if not found:
        raise HTTPException(status_code=404, detail="Article not found")


class ReadInput(BaseModel):
    article_ids: list[int]


@router.post("/read", status_code=204)
def mark_read(form: ReadInput, user: dict = Depends(current_user)):
    with get_connection() as conn:
        conn.execute("SELECT news_mark_read(%s, %s)", (user["id"], form.article_ids))
