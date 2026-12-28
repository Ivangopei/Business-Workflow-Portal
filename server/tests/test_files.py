import io
import zipfile

import boto3
import pytest
import requests
from moto import mock_aws

from app import storage

PDF = b"%PDF-1.7 hello"
BUCKET = storage.BUCKET


def office_file(*names):
    content = io.BytesIO()
    with zipfile.ZipFile(content, "w") as file:
        for name in names:
            file.writestr(name, "x")
    return content.getvalue()


@pytest.fixture(autouse=True)
def bucket():
    storage.s3.cache_clear()
    with mock_aws():
        s3 = boto3.client("s3", region_name="us-east-2", aws_access_key_id="test", aws_secret_access_key="test")
        s3.create_bucket(Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": "us-east-2"})
        yield s3
    storage.s3.cache_clear()


def stored(bucket):
    return [item["Key"] for item in bucket.list_objects_v2(Bucket=BUCKET).get("Contents", [])]


def upload(user, content=PDF, name="permit.pdf", document_id=4):
    url = f"/api/documents/{document_id}/file"
    start = user.post(f"{url}/start", json={"file_name": name}).json()
    sent = requests.post(start["url"], data=start["fields"], files={"file": content})
    assert sent.status_code == 204
    return user.post(f"{url}/finish", json={"file_name": name, "upload_id": start["upload_id"]})


def document(user, document_id=4):
    return next(row for row in user.get("/api/documents").json() if row["id"] == document_id)


def test_upload_and_download(user, bucket):
    assert upload(user, name="permit №1.pdf").status_code == 200
    assert document(user)["file_name"] == "permit №1.pdf"
    assert (document(user)["file_size"], document(user)["status"]) == (len(PDF), "received")
    assert [path.split("/")[0] for path in stored(bucket)] == ["documents"]  # nothing left in incoming/

    link = user.get("/api/documents/4/file").json()["url"]
    assert link.startswith(f"https://{BUCKET}.s3.us-east-2.amazonaws.com/") and "X-Amz-Expires=60" in link
    file = requests.get(link)
    assert file.content == PDF
    assert file.headers["content-disposition"].startswith("attachment")

    actions = [row["action"] for row in user.get("/api/activity").json()[:2]]
    assert actions == ["Downloaded file from", "Uploaded file for"]


def test_upload_permission_is_limited():
    form = storage.start_upload(4, "a.pdf")
    other = storage.start_upload(4, "a.pdf")
    assert form["fields"]["key"] != other["fields"]["key"]
    assert form["fields"]["key"].startswith("incoming/4/")


def test_fake_files_are_refused(user, bucket):
    fakes = [
        (b"<script>", "a.pdf"),
        (b"MZ program", "a.docx"),
        (office_file("other.xml"), "a.docx"),
        (office_file("word/document.xml", "word/vbaProject.bin"), "a.docx"),
        (office_file("word/document.xml"), "a.xlsx"),
    ]
    for content, name in fakes:
        assert upload(user, content, name).status_code == 400, name
    assert user.post("/api/documents/4/file/start", json={"file_name": "a.html"}).status_code == 400
    assert document(user)["file_name"] is None
    assert stored(bucket) == []

    assert upload(user, office_file("word/document.xml"), "a.DOCX").status_code == 200


def test_old_files_are_deleted(user, bucket):
    upload(user)
    first = stored(bucket)
    upload(user)
    assert len(stored(bucket)) == 1 and stored(bucket) != first  # replaced

    assert user.delete("/api/documents/4/file").status_code == 204
    assert stored(bucket) == [] and document(user)["file_name"] is None
    assert user.get("/api/documents/4/file").status_code == 404

    upload(user)
    user.delete("/api/documents/4")
    assert stored(bucket) == []

    upload(user, document_id=7)
    user.delete("/api/clients/4")  # document 7's client
    assert stored(bucket) == []


def test_a_failed_delete_is_tried_again(user, bucket, monkeypatch):
    upload(user)

    def fail(path):
        raise storage.BotoCoreError()

    with monkeypatch.context() as broken:
        broken.setattr(storage, "delete", fail)
        assert user.delete("/api/documents/4").status_code == 204
    assert len(stored(bucket)) == 1
    storage.delete_old_files()
    assert stored(bucket) == []


def test_missing_documents_and_uploads(user, bucket):
    assert upload(user, document_id=999).status_code == 404
    assert stored(bucket) == []
    finish = {"file_name": "a.pdf", "upload_id": "0" * 32}
    assert user.post("/api/documents/4/file/finish", json=finish).status_code == 502
    assert user.post("/api/documents/4/file/finish", json={**finish, "upload_id": "../x"}).status_code == 422


def test_uploads_can_be_off(user, monkeypatch):
    assert user.get("/api/settings").json()["uploads_on"] is True
    monkeypatch.setattr(storage, "BUCKET", None)
    assert user.get("/api/settings").json()["uploads_on"] is False
    assert user.post("/api/documents/4/file/start", json={"file_name": "a.pdf"}).status_code == 503
    assert user.delete("/api/documents/1").status_code == 204
