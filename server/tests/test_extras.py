import io
import json
from datetime import date

from conftest import EMAIL

from app.db import get_connection
from app.routes import news


def latest(user, count=1, **params):
    rows = user.get("/api/activity", params=params).json()[:count]
    return [(row["action"], row["target"]) for row in rows]


def test_activity_records_changes(user):
    task = {"client_id": 1, "title": "File form", "status": "todo"}
    task_id = user.post("/api/tasks", json=task).json()["id"]
    assert latest(user) == [("Added task", "File form")]

    url = f"/api/tasks/{task_id}"
    user.put(url, json={**task, "status": "waiting", "waiting_on_contact_id": 1})
    assert latest(user) == [("Marked as waiting on John Smith:", "File form")]
    user.put(url, json={**task, "status": "done"})
    assert latest(user) == [("Completed task", "File form")]

    before = user.get("/api/activity").json()[0]
    assert before["user_name"] == "Test"
    user.put(url, json={**task, "status": "done"})  # nothing changed
    assert user.get("/api/activity").json()[0] == before

    user.put(url, json={**task, "status": "done", "project_id": 1})
    assert latest(user) == [("Edited task", "File form")]
    user.delete(url)
    assert latest(user) == [("Deleted task", "File form")]


def test_deleting_a_client_or_project_is_one_line(user):
    before = len(user.get("/api/activity").json())
    user.delete("/api/projects/1")  # has tasks, which stay
    user.delete("/api/clients/2")  # has a contact, project, tasks and follow-ups
    assert latest(user, 2) == [("Deleted client", "XYZ Logistics"), ("Deleted project", "ABC Manufacturing Hiring")]
    assert len(user.get("/api/activity").json()) == before + 2


def test_follow_up_activity_and_last_activity(user):
    def client():
        return next(row for row in user.get("/api/clients").json() if row["id"] == 4)

    before = client()["last_activity"]
    user.put("/api/followups/2/done", json={"done": True})
    assert latest(user) == [("Completed follow-up", "Get shift requirements for new roles")]
    assert client()["last_activity"] > before


def test_notes(user):
    note_id = user.post("/api/activity/notes", json={"client_id": 3, "text": "Called, 100% sure"}).json()["id"]
    assert user.get("/api/activity", params={"type": "note", "search": "100%"}).json()[0]["id"] == note_id
    assert user.get("/api/activity", params={"search": "200%"}).json() == []

    assert user.post("/api/activity/notes", json={"client_id": 999, "text": "x"}).status_code == 400
    assert user.delete(f"/api/activity/notes/{note_id}").status_code == 204
    other = next(row for row in user.get("/api/activity").json() if row["type"] != "note")
    assert user.delete(f"/api/activity/notes/{other['id']}").status_code == 404  # history stays


def test_activity_pages(user):
    for number in range(60):
        user.post("/api/activity/notes", json={"client_id": 1, "text": f"note {number}"})
    first = user.get("/api/activity", params={"type": "note"}).json()
    second = user.get("/api/activity", params={"type": "note", "before_id": first[-1]["id"]}).json()
    assert len(first) == 50 and len(second) == 11  # 60 plus one in the dummy data
    assert first[-1]["id"] > second[0]["id"]


def test_search(user):
    results = user.get("/api/search", params={"q": " JOHN "}).json()
    assert ("contact", "John Smith") in [(row["type"], row["title"]) for row in results]
    assert {"task"} < {row["type"] for row in results}
    assert user.get("/api/search", params={"q": "sarah@xyz"}).json()[0]["title"] == "Sarah Miller"
    assert user.get("/api/search", params={"q": "%"}).json() == []
    assert user.get("/api/search", params={"q": " "}).json() == []


def test_settings(user):
    settings = user.get("/api/settings").json()
    assert (settings["default_priority"], settings["hours_start"], settings["timezone"]) == ("medium", "09:00", None)

    form = {**settings, "company_name": "Keystone", "timezone": "Pacific/Honolulu", "waiting_days": 7}
    assert user.put("/api/settings", json=form).json()["waiting_days"] == 7
    with get_connection() as conn:
        assert conn.execute("SELECT current_setting('timezone') AS zone").fetchone()["zone"] == "Pacific/Honolulu"

    assert user.put("/api/settings", json={**form, "timezone": "Mars/Base"}).status_code == 422
    assert user.put("/api/settings", json={**form, "hours_end": "08:00"}).status_code == 400
    assert user.put("/api/settings", json={**form, "waiting_days": 0}).status_code == 422


def test_changing_your_name(user):
    assert user.put("/api/auth/me", json={"name": "New Name"}).status_code == 200
    assert user.get("/api/auth/me").json() == {"name": "New Name", "email": EMAIL}


def test_waiting_days(user):
    def days(title):
        return next(task["waiting_days"] for task in user.get("/api/tasks").json() if task["title"] == title)

    assert days("Get signed job descriptions") == 5
    assert days("Review candidate documents") is None
    task = {"client_id": 1, "title": "New wait", "status": "waiting", "waiting_on_contact_id": 1}
    user.post("/api/tasks", json=task)
    assert days("New wait") == 0


def test_news(user, monkeypatch):
    def document(number, url="https://www.federalregister.gov/d/1"):
        return {"document_number": number, "title": number, "abstract": None, "type": "Rule", "html_url": url,
                "publication_date": date.today().isoformat(), "agencies": [{"name": "Labor Department"}]}

    def answer(url, timeout):
        found = [document("both")] if "H-2" in url else []
        return io.BytesIO(json.dumps({"results": [*found, document("bad", "javascript:alert(1)")]}).encode())

    monkeypatch.setattr(news, "saved", {"time": 0.0, "articles": None})
    monkeypatch.setattr(news, "urlopen", answer)
    articles = user.get("/api/news").json()
    assert [(article["id"], article["programs"]) for article in articles] == [("both", ["h2a", "h2b"])]

    def offline(url, timeout):
        raise OSError

    monkeypatch.setattr(news, "urlopen", offline)
    assert user.get("/api/news").json() == articles  # keeps the last answer
    monkeypatch.setattr(news, "saved", {"time": 0.0, "articles": None})
    assert user.get("/api/news").status_code == 502
