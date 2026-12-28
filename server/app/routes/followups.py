from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import AwareDatetime, BaseModel, Field

from app.db import get_connection

router = APIRouter(prefix="/api/followups", tags=["followups"])


class FollowUpInput(BaseModel):
    """What the New follow-up / Edit follow-up form sends."""

    contact_id: int
    subject: str = Field(min_length=1)
    method: Literal["call", "email", "meeting"]
    due_at: AwareDatetime  # must include a time zone


class DoneInput(BaseModel):
    done: bool


@router.get("")
def list_follow_ups():
    with get_connection() as conn:
        return conn.execute("SELECT * FROM follow_ups_list()").fetchall()


@router.post("", status_code=201)
def create_follow_up(follow_up: FollowUpInput):
    with get_connection() as conn:
        return conn.execute(
            "SELECT follow_ups_create(%s, %s, %s, %s) AS id",
            (follow_up.contact_id, follow_up.subject, follow_up.method, follow_up.due_at),
        ).fetchone()


@router.put("/{follow_up_id}")
def update_follow_up(follow_up_id: int, follow_up: FollowUpInput):
    with get_connection() as conn:
        updated = conn.execute(
            "SELECT follow_ups_update(%s, %s, %s, %s, %s) AS updated",
            (follow_up_id, follow_up.contact_id, follow_up.subject, follow_up.method, follow_up.due_at),
        ).fetchone()["updated"]

    if not updated:
        raise HTTPException(status_code=404, detail="Follow-up not found")

    return {"id": follow_up_id}


@router.put("/{follow_up_id}/done")
def set_done(follow_up_id: int, form: DoneInput):
    with get_connection() as conn:
        updated = conn.execute(
            "SELECT follow_ups_set_done(%s, %s) AS updated", (follow_up_id, form.done)
        ).fetchone()["updated"]

    if not updated:
        raise HTTPException(status_code=404, detail="Follow-up not found")

    return {"id": follow_up_id}


@router.delete("/{follow_up_id}", status_code=204)
def delete_follow_up(follow_up_id: int):
    with get_connection() as conn:
        deleted = conn.execute(
            "SELECT follow_ups_delete(%s) AS deleted", (follow_up_id,)
        ).fetchone()["deleted"]

    if not deleted:
        raise HTTPException(status_code=404, detail="Follow-up not found")
