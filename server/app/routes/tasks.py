from datetime import date
from typing import Literal

import psycopg
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator

from app.db import get_connection

router = APIRouter(prefix="/api/tasks", tags=["tasks"])  # all routes in this file start with /api/tasks


@router.get("")  # GET /api/tasks: returns a list of tasks
def list_tasks():
    query = """
        SELECT
            t.id,
            t.title,
            t.status,
            t.priority,
            t.due_date,
            t.client_id,
            t.project_id,
            t.waiting_on_contact_id,
            CURRENT_DATE - t.waiting_since AS waiting_days,
            c.name  AS client,
            p.name  AS project,
            ct.name AS waiting_on,
            (t.due_date < CURRENT_DATE AND t.status <> 'done') AS overdue
        FROM tasks t
        JOIN clients c        ON c.id  = t.client_id
        LEFT JOIN projects p  ON p.id  = t.project_id
        LEFT JOIN contacts ct ON ct.id = t.waiting_on_contact_id
        ORDER BY t.due_date NULLS LAST, t.id
    """

    with get_connection() as conn:  # opens a connection and closes it when the block ends
        tasks = conn.execute(query).fetchall()  # each row comes back as a dictionary (dict_row)

    return tasks


class TaskInput(BaseModel):
    """What the New task / Edit task form sends."""

    client_id: int
    project_id: int | None = None
    title: str = Field(min_length=1)
    status: Literal["todo", "in-progress", "waiting", "done"] = "todo"
    priority: Literal["high", "medium", "low"] = "medium"
    due_date: date | None = None
    waiting_on_contact_id: int | None = None

    @model_validator(mode="after")
    def check_waiting_on(self):
        # Same rule as the waiting_needs_contact constraint in the table
        if self.status == "waiting" and self.waiting_on_contact_id is None:
            raise ValueError("A waiting task needs a contact to wait on")
        if self.status != "waiting":
            self.waiting_on_contact_id = None
        return self


def to_proc_params(task: TaskInput):
    """The values tasks_create / tasks_update expect, in order."""
    return (task.client_id, task.project_id, task.title, task.status,
            task.priority, task.due_date, task.waiting_on_contact_id)


@router.post("", status_code=201)  # POST /api/tasks: adds a task
def create_task(task: TaskInput):
    try:
        with get_connection() as conn:
            new_id = conn.execute(
                "SELECT tasks_create(%s, %s, %s, %s, %s, %s, %s) AS id",
                to_proc_params(task),
            ).fetchone()["id"]
    except psycopg.errors.RaiseException as err:
        # the RAISE EXCEPTION checks in tasks_check_links
        raise HTTPException(status_code=400, detail=err.diag.message_primary)

    return {"id": new_id}


@router.put("/{task_id}")  # PUT /api/tasks/5: edits task 5
def update_task(task_id: int, task: TaskInput):
    try:
        with get_connection() as conn:
            updated = conn.execute(
                "SELECT tasks_update(%s, %s, %s, %s, %s, %s, %s, %s) AS updated",
                (task_id, *to_proc_params(task)),
            ).fetchone()["updated"]
    except psycopg.errors.RaiseException as err:
        raise HTTPException(status_code=400, detail=err.diag.message_primary)

    if not updated:
        raise HTTPException(status_code=404, detail="Task not found")

    return {"id": task_id}


@router.delete("/{task_id}", status_code=204)  # DELETE /api/tasks/5: deletes task 5
def delete_task(task_id: int):
    with get_connection() as conn:
        deleted = conn.execute(
            "SELECT tasks_delete(%s) AS deleted", (task_id,)
        ).fetchone()["deleted"]

    if not deleted:
        raise HTTPException(status_code=404, detail="Task not found")