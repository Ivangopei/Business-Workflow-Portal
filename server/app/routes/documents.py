from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import storage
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
    storage.delete_old_files()


# uploading takes three steps, so big files don't have to pass through this api:
# 1. start_upload gives the browser permission to send one file to the bucket
# 2. the browser sends it there
# 3. finish_upload checks what arrived and links it to the document
class UploadInput(BaseModel):
    file_name: str = Field(min_length=1, max_length=200)


class FinishInput(UploadInput):
    upload_id: str = Field(pattern="^[0-9a-f]{32}$")


@router.post("/{document_id}/file/start")
def start_upload(document_id: int, form: UploadInput):
    return storage.start_upload(document_id, form.file_name)


@router.post("/{document_id}/file/finish")
def finish_upload(document_id: int, form: FinishInput):
    path, size = storage.finish_upload(document_id, form.upload_id, form.file_name)

    with get_connection() as conn:
        found = conn.execute(
            "SELECT documents_set_file(%s, %s, %s, %s) AS found", (document_id, path, form.file_name, size)
        ).fetchone()["found"]

    if not found:
        storage.delete(path)
        raise HTTPException(status_code=404, detail="Document not found")

    storage.delete_old_files()  # the one it replaced
    return {"id": document_id}


@router.get("/{document_id}/file")
def open_file(document_id: int):
    storage.check_is_on()
    with get_connection() as conn:
        file = conn.execute("SELECT * FROM documents_open_file(%s)", (document_id,)).fetchone()

    if file is None:
        raise HTTPException(status_code=404, detail="This document has no file")

    return {"url": storage.download_link(file["file_path"], file["file_name"])}


@router.delete("/{document_id}/file", status_code=204)
def remove_file(document_id: int):
    with get_connection() as conn:
        removed = conn.execute(
            "SELECT documents_remove_file(%s) AS removed", (document_id,)
        ).fetchone()["removed"]

    if not removed:
        raise HTTPException(status_code=404, detail="This document has no file")
    storage.delete_old_files()
