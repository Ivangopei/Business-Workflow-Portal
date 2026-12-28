from datetime import time
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app import storage
from app.db import get_connection

router = APIRouter(prefix="/api/settings", tags=["settings"])


class SettingsInput(BaseModel):
    """What the Settings page sends."""

    company_name: str = Field(max_length=200)
    timezone: Literal[
        "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix",
        "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu",
    ] | None
    hours_start: time
    hours_end: time
    default_priority: Literal["high", "medium", "low"]
    default_method: Literal["call", "email", "meeting"]
    waiting_days: int = Field(ge=1, le=365)


@router.get("")
def get_settings():
    with get_connection() as conn:
        settings = conn.execute("SELECT * FROM settings_get()").fetchone()
    return {**settings, "uploads_on": storage.is_on()}


@router.put("")
def update_settings(form: SettingsInput):
    with get_connection() as conn:
        conn.execute(
            "SELECT settings_update(%s, %s, %s, %s, %s, %s, %s)",
            (form.company_name.strip(), form.timezone, form.hours_start, form.hours_end,
             form.default_priority, form.default_method, form.waiting_days),
        )
    return get_settings()
