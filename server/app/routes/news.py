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

BUTTON_MINUTES = 2  # "Check now" asks every source that wasn't asked in the last 2 minutes
FAILED_MINUTES = 15  # a site that didn't answer gets a longer break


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
    """Asks the sources whose turn it is. The page calls this every minute while it's open."""
    keys = list(SOURCES)
    minutes = [BUTTON_MINUTES if now else SOURCES[key]["minutes"] for key in keys]
    with get_connection() as conn:
        # marks them as checked right away, so two open pages don't both ask
        due = [row["source"] for row in conn.execute(
            "SELECT * FROM news_start_check(%s, %s, %s)", (keys, minutes, BUTTON_MINUTES if now else FAILED_MINUTES)
        )]

    if due:
        with ThreadPoolExecutor(max_workers=len(due)) as pool:
            results = list(pool.map(try_source, due))
        with get_connection() as conn:
            for key, articles in zip(due, results):
                conn.execute("SELECT news_save(%s, %s)", (key, None if articles is None else Jsonb(articles)))

    # someone else's page may have found the new articles, so the page compares this with its own
    with get_connection() as conn:
        newest = conn.execute("SELECT news_newest_id() AS id").fetchone()["id"]
    return {"checked": len(due), "newest_id": newest}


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
