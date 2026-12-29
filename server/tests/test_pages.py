from datetime import datetime, timedelta, timezone


def find(rows, record_id):
    return next((row for row in rows if row["id"] == record_id), None)


def test_clients_contacts_and_tasks(user):
    client = {"name": "New Co", "type": "business", "location": "Dover", "primary_contact": "Ann", "programs": ["h2a"]}
    client_id = user.post("/api/clients", json=client).json()["id"]
    contact_id = user.post("/api/contacts", json={"client_id": client_id, "name": "Bo"}).json()["id"]

    task = {"client_id": client_id, "title": "Sign", "status": "waiting", "waiting_on_contact_id": contact_id}
    assert user.post("/api/tasks", json=task).status_code == 201
    assert user.delete(f"/api/contacts/{contact_id}").status_code == 400  # a task waits on them

    assert user.delete(f"/api/clients/{client_id}").status_code == 204
    assert find(user.get("/api/contacts").json(), contact_id) is None


def test_individual_keeps_email_and_phone(user):
    form = {"name": "Ana Cruz", "type": "individual", "location": "Dover", "email": "ana@test.dev", "phone": "555"}
    client_id = user.post("/api/clients", json=form).json()["id"]

    def saved():
        client = find(user.get("/api/clients").json(), client_id)
        return client["primary_email"], client["primary_phone"]

    assert saved() == ("ana@test.dev", "555")
    assert user.put(f"/api/clients/{client_id}", json={**form, "location": "Newark"}).status_code == 200
    assert saved() == ("ana@test.dev", "555")
    user.put(f"/api/clients/{client_id}", json={**form, "email": None})  # taking one out on purpose
    assert saved() == (None, "555")

    assert user.put(f"/api/clients/{client_id}", json={**form, "email": None, "phone": None}).status_code == 422
    assert user.post("/api/clients", json={"name": "Co", "type": "business", "location": "Dover"}).status_code == 422


def test_projects(user):
    form = {"client_id": 5, "name": "Spring crew", "program": "h2b", "status": "active"}
    project_id = user.post("/api/projects", json=form).json()["id"]
    url = f"/api/projects/{project_id}"

    user.post("/api/tasks", json={"client_id": 5, "project_id": project_id, "title": "A", "status": "done"})
    user.post("/api/tasks", json={"client_id": 5, "project_id": project_id, "title": "B"})
    project = user.get(url).json()
    assert (project["total_tasks"], project["completed"], project["progress"]) == (2, 1, 50)
    assert len(project["tasks"]) == 2

    assert user.put(url, json={**form, "status": "on-hold"}).status_code == 200
    assert user.get(url).json()["status"] == "on-hold"

    moved = user.put(url, json={**form, "client_id": 1})  # its tasks belong to client 5
    assert moved.status_code == 400 and "tasks" in moved.json()["detail"]

    tasks_before = len(user.get("/api/tasks").json())
    assert user.delete(url).status_code == 204
    assert user.get(url).status_code == 404
    assert len(user.get("/api/tasks").json()) == tasks_before


def test_follow_ups(user):
    now = datetime.now(timezone.utc)
    form = {"contact_id": 2, "subject": "Call back", "method": "call", "due_at": (now - timedelta(days=3)).isoformat()}
    follow_up_id = user.post("/api/followups", json=form).json()["id"]
    url = f"/api/followups/{follow_up_id}"

    def group():
        return find(user.get("/api/followups").json(), follow_up_id)["due_group"]

    assert group() == "overdue"
    user.put(url, json={**form, "due_at": (now + timedelta(days=30)).isoformat()})
    assert group() == "later"

    before = find(user.get("/api/contacts").json(), 2)["last_contacted_on"]
    user.put(f"{url}/done", json={"done": True})
    assert group() == "completed"
    assert find(user.get("/api/contacts").json(), 2)["last_contacted_on"] > before
    user.put(f"{url}/done", json={"done": False})
    assert group() == "later"

    assert user.post("/api/followups", json={**form, "due_at": "2027-01-01T09:00:00"}).status_code == 422
    assert user.delete(url).status_code == 204


def test_documents(user):
    form = {"client_id": 1, "name": "Permit", "category": "License", "status": "waiting"}
    document_id = user.post("/api/documents", json=form).json()["id"]
    url = f"/api/documents/{document_id}"

    def document():
        return find(user.get("/api/documents").json(), document_id)

    assert document()["received_on"] is None
    user.put(url, json={**form, "status": "received"})
    assert document()["status"] == "received" and document()["received_on"]
    user.put(url, json={**form, "status": "received", "expires_on": "2020-01-01"})
    assert document()["status"] == "expiring"
    assert user.delete(url).status_code == 204
    assert document() is None


def test_unknown_ids(user):
    for page in ("projects", "followups", "documents"):
        assert user.delete(f"/api/{page}/99999").status_code == 404
    form = {"client_id": 99999, "name": "X", "program": "h2a"}
    assert user.post("/api/projects", json=form).status_code == 400


def test_business_timezone(monkeypatch):
    from app import db

    for zone in ("Asia/Tokyo", "America/Chicago"):
        monkeypatch.setattr(db, "BUSINESS_TIMEZONE", zone)
        with db.get_connection() as conn:
            assert conn.execute("SELECT current_setting('timezone') AS zone").fetchone()["zone"] == zone
