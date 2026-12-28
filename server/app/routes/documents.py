from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.db import get_connection

router = APIRouter(prefix="/api/documents", tags=["documents"])


class DocumentInput(BaseModel):
    """What the Add document / Edit document form sends."""

    client_id: int
    name: str = Field(min_length=1)
    category: str = Field(min_length=1)
    status: Literal["received", "waiting", "missing"]
    expires_on: date | None = None


@router.get("")
def list_documents():
    with get_connection() as conn:
        return conn.execute("SELECT * FROM documents_list()").fetchall()


@router.post("", status_code=201)
def create_document(document: DocumentInput):
    with get_connection() as conn:
        return conn.execute(
            "SELECT documents_create(%s, %s, %s, %s, %s) AS id",
            (document.client_id, document.name, document.category, document.status, document.expires_on),
        ).fetchone()


@router.put("/{document_id}")
def update_document(document_id: int, document: DocumentInput):
    with get_connection() as conn:
        updated = conn.execute(
            "SELECT documents_update(%s, %s, %s, %s, %s, %s) AS updated",
            (document_id, document.client_id, document.name, document.category,
             document.status, document.expires_on),
        ).fetchone()["updated"]

    if not updated:
        raise HTTPException(status_code=404, detail="Document not found")

    return {"id": document_id}


@router.delete("/{document_id}", status_code=204)
def delete_document(document_id: int):
    with get_connection() as conn:
        deleted = conn.execute(
            "SELECT documents_delete(%s) AS deleted", (document_id,)
        ).fetchone()["deleted"]

    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found")
