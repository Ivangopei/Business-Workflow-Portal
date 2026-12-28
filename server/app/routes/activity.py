from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.db import get_connection

router = APIRouter(prefix="/api/activity", tags=["activity"])

ActivityType = Literal["client", "contact", "project", "task", "follow-up", "document", "note"]


class NoteInput(BaseModel):
    client_id: int
    text: str = Field(min_length=1, max_length=2000)


@router.get("")
def list_activity(type: ActivityType | None = None, search: str = "", before_id: int | None = None):
    with get_connection() as conn:
        return conn.execute(
            "SELECT * FROM activity_list(%s, %s, %s)", (type, search.strip(), before_id)
        ).fetchall()


@router.post("/notes", status_code=201)
def add_note(note: NoteInput):
    with get_connection() as conn:
        return conn.execute("SELECT activity_add_note(%s, %s) AS id", (note.client_id, note.text)).fetchone()


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: int):
    with get_connection() as conn:
        deleted = conn.execute("SELECT activity_delete_note(%s) AS deleted", (note_id,)).fetchone()["deleted"]

    if not deleted:
        raise HTTPException(status_code=404, detail="Note not found")
