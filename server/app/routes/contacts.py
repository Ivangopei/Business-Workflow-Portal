import psycopg
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.db import get_connection

router = APIRouter(prefix="/api/contacts", tags=["contacts"])  # all routes in this file start with /api/contacts


@router.get("")  # GET /api/contacts: returns a list of contacts
def list_contacts():
    query = """
        SELECT
            ct.id,
            ct.name,
            ct.role,
            ct.email,
            ct.phone,
            ct.is_primary,
            ct.last_contacted_on,
            c.id   AS client_id,
            c.name AS company
        FROM contacts ct
        JOIN clients c ON c.id = ct.client_id
        ORDER BY c.name, ct.is_primary DESC, ct.name
    """

    with get_connection() as conn:
        contacts = conn.execute(query).fetchall()

    return contacts


class ContactInput(BaseModel):
    """What the Add contact / Edit contact form sends."""

    client_id: int
    name: str = Field(min_length=1)
    role: str | None = None
    email: str | None = None
    phone: str | None = None
    is_primary: bool = False


def to_proc_params(contact: ContactInput):
    """The values contacts_create / contacts_update expect, in order.
    Empty text becomes None, so the database stores NULL instead of ''."""
    return (contact.client_id, contact.name.strip(),
            (contact.role or "").strip() or None,
            (contact.email or "").strip() or None,
            (contact.phone or "").strip() or None,
            contact.is_primary)


@router.post("", status_code=201)  # POST /api/contacts: adds a contact
def create_contact(contact: ContactInput):
    with get_connection() as conn:
        new_id = conn.execute(
            "SELECT contacts_create(%s, %s, %s, %s, %s, %s) AS id",
            to_proc_params(contact),
        ).fetchone()["id"]

    return {"id": new_id}


@router.put("/{contact_id}")  # PUT /api/contacts/5: edits contact 5
def update_contact(contact_id: int, contact: ContactInput):
    try:
        with get_connection() as conn:
            updated = conn.execute(
                "SELECT contacts_update(%s, %s, %s, %s, %s, %s, %s) AS updated",
                (contact_id, *to_proc_params(contact)),
            ).fetchone()["updated"]
    except psycopg.errors.RaiseException as err:
        # the RAISE EXCEPTION check in contacts_update
        raise HTTPException(status_code=400, detail=err.diag.message_primary)

    if not updated:
        raise HTTPException(status_code=404, detail="Contact not found")

    return {"id": contact_id}


@router.delete("/{contact_id}", status_code=204)  # DELETE /api/contacts/5: deletes contact 5
def delete_contact(contact_id: int):
    try:
        with get_connection() as conn:
            deleted = conn.execute(
                "SELECT contacts_delete(%s) AS deleted", (contact_id,)
            ).fetchone()["deleted"]
    except psycopg.errors.RaiseException as err:
        # the RAISE EXCEPTION check in contacts_delete
        raise HTTPException(status_code=400, detail=err.diag.message_primary)

    if not deleted:
        raise HTTPException(status_code=404, detail="Contact not found")