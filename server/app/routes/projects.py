from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.db import get_connection

router = APIRouter(prefix="/api/projects", tags=["projects"])


class ProjectInput(BaseModel):
    """What the New project / Edit project form sends."""

    client_id: int
    name: str = Field(min_length=1)
    program: Literal["h2a", "h2b", "eb3"]
    status: Literal["active", "on-hold", "completed"] = "active"


@router.get("")
def list_projects():
    with get_connection() as conn:
        return conn.execute("SELECT * FROM projects_list()").fetchall()


@router.get("/{project_id}")
def get_project(project_id: int):
    with get_connection() as conn:
        project = conn.execute("SELECT * FROM projects_list(%s)", (project_id,)).fetchone()
        if project is None:
            raise HTTPException(status_code=404, detail="Project not found")

        project["tasks"] = conn.execute("SELECT * FROM projects_tasks(%s)", (project_id,)).fetchall()

    return project


@router.post("", status_code=201)
def create_project(project: ProjectInput):
    with get_connection() as conn:
        return conn.execute(
            "SELECT projects_create(%s, %s, %s, %s) AS id",
            (project.client_id, project.name, project.program, project.status),
        ).fetchone()


@router.put("/{project_id}")
def update_project(project_id: int, project: ProjectInput):
    with get_connection() as conn:
        updated = conn.execute(
            "SELECT projects_update(%s, %s, %s, %s, %s) AS updated",
            (project_id, project.client_id, project.name, project.program, project.status),
        ).fetchone()["updated"]

    if not updated:
        raise HTTPException(status_code=404, detail="Project not found")

    return {"id": project_id}


@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: int):
    with get_connection() as conn:
        deleted = conn.execute(
            "SELECT projects_delete(%s) AS deleted", (project_id,)
        ).fetchone()["deleted"]

    if not deleted:
        raise HTTPException(status_code=404, detail="Project not found")
