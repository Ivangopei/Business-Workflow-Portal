from fastapi import APIRouter

from app.db import get_connection

router = APIRouter(prefix="/api/search", tags=["search"])


@router.get("")
def search(q: str = ""):
    text = q.strip()
    if not text:
        return []
    with get_connection() as conn:
        return conn.execute("SELECT * FROM search_all(%s)", (text,)).fetchall()
