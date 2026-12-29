from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator

from app import storage
from app.db import get_connection

router = APIRouter(prefix="/api/clients", tags=["clients"])


@router.get("")
def list_clients():
    query = """
        SELECT
            c.id,
            c.name,
            c.type,
            c.industry,
            c.location,
            c.status,
            ct.name  AS primary_contact,
            ct.email AS primary_email,
            ct.phone AS primary_phone,
            string_agg(DISTINCT p.program, ', ') AS programs,
            (SELECT COUNT(*)
               FROM tasks t
              WHERE t.client_id = c.id AND t.status <> 'done') AS open_tasks,
            COALESCE((SELECT MAX(a.happened_at)
                        FROM activity a
                       WHERE a.client_id = c.id), c.created_at) AS last_activity
        FROM clients c
        LEFT JOIN contacts ct ON ct.client_id = c.id AND ct.is_primary
        LEFT JOIN projects p  ON p.client_id = c.id
        GROUP BY c.id, ct.name, ct.email, ct.phone
        ORDER BY c.name
    """

    with get_connection() as conn:
        clients = conn.execute(query).fetchall()

    return clients


class ClientInput(BaseModel):
    """What the Add client / Edit client form sends."""

    name: str = Field(min_length=1)
    type: Literal["business", "individual"]
    industry: str | None = None
    location: str = Field(min_length=1)
    status: Literal["active", "waiting", "onboarding"] = "onboarding"
    primary_contact: str | None = None  # the contact person's name, for businesses
    email: str | None = None  # for individuals
    phone: str | None = None
    programs: list[Literal["h2a", "h2b", "eb3"]] = []

    @model_validator(mode="after")
    def check_contact(self):
        if self.type == "business" and not self.primary_contact:
            raise ValueError("a business needs a primary contact")
        if self.type == "individual" and not (self.email or self.phone):
            raise ValueError("an individual needs an email or a phone")
        return self


def to_proc_params(client: ClientInput):
    """Turns the form data into the values the stored procs expect.

    Businesses have a contact person. For individuals, the client is
    their own contact, with an email, a phone or both.
    """
    if client.type == "business":
        contact_name, email, phone = client.primary_contact, None, None
        industry = client.industry or None
    else:
        contact_name = client.name
        email, phone = client.email or None, client.phone or None
        industry = None

    return (client.name, client.type, industry, client.location, client.status,
            contact_name, email, phone, client.programs)


@router.post("", status_code=201)
def create_client(client: ClientInput):
    with get_connection() as conn:
        new_id = conn.execute(
            "SELECT clients_create(%s, %s, %s, %s, %s, %s, %s, %s, %s) AS id",
            to_proc_params(client),
        ).fetchone()["id"]

    return {"id": new_id}


@router.put("/{client_id}")
def update_client(client_id: int, client: ClientInput):
    with get_connection() as conn:
        updated = conn.execute(
            "SELECT clients_update(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) AS updated",
            (client_id, *to_proc_params(client)),
        ).fetchone()["updated"]

    if not updated:
        raise HTTPException(status_code=404, detail="Client not found")

    return {"id": client_id}


@router.delete("/{client_id}", status_code=204)
def delete_client(client_id: int):
    with get_connection() as conn:
        deleted = conn.execute(
            "SELECT clients_delete(%s) AS deleted", (client_id,)
        ).fetchone()["deleted"]

    if not deleted:
        raise HTTPException(status_code=404, detail="Client not found")
    storage.delete_old_files()
