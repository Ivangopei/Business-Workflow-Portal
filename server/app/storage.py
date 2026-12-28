"""Client files, kept in a private S3 bucket. The database only knows where they are."""

import io
import logging
import os
import zipfile
from functools import cache
from pathlib import PurePath
from urllib.parse import quote
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException

from app.db import get_connection

logger = logging.getLogger("atlas")

BUCKET = os.environ.get("S3_BUCKET")
MAX_BYTES = 25 * 1024 * 1024
UPLOAD_SECONDS = 10 * 60
DOWNLOAD_SECONDS = 60

# how each kind of file starts. word and excel files are zip files, checked further below.
FILE_STARTS = {
    ".pdf": b"%PDF-",
    ".jpg": b"\xff\xd8\xff",
    ".jpeg": b"\xff\xd8\xff",
    ".png": b"\x89PNG\r\n\x1a\n",
    ".docx": b"PK\x03\x04",
    ".xlsx": b"PK\x03\x04",
}
OFFICE_PARTS = {".docx": "word/document.xml", ".xlsx": "xl/workbook.xml"}


def is_on() -> bool:
    return bool(BUCKET)


def check_is_on():
    if not is_on():
        raise HTTPException(status_code=503, detail="File uploads aren't set up yet.")


@cache
def s3():
    region = os.environ.get("S3_REGION")
    return boto3.client(
        "s3",
        region_name=region,
        aws_access_key_id=os.environ.get("S3_KEY_ID"),
        aws_secret_access_key=os.environ.get("S3_SECRET_KEY"),
        config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"},
                      connect_timeout=5, read_timeout=20, retries={"max_attempts": 2}),
    )


def file_type(file_name: str) -> str:
    extension = PurePath(file_name).suffix.lower()
    if extension not in FILE_STARTS:
        raise HTTPException(status_code=400, detail="Only PDF, JPG, PNG, Word (.docx) and Excel (.xlsx) files can be uploaded.")
    return extension


def looks_right(content: bytes, extension: str) -> bool:
    """Checks what's inside, because anyone can rename a file."""
    if not content.startswith(FILE_STARTS[extension]):
        return False
    if extension in OFFICE_PARTS:
        try:
            names = zipfile.ZipFile(io.BytesIO(content)).namelist()
        except zipfile.BadZipFile:
            return False
        # files with macros can run code, so they aren't allowed
        return OFFICE_PARTS[extension] in names and not any(name.lower().endswith("vbaproject.bin") for name in names)
    return True


def incoming_path(document_id: int, upload_id: str) -> str:
    # the bucket deletes anything left in incoming/ after a day
    return f"incoming/{document_id}/{upload_id}"


def start_upload(document_id: int, file_name: str) -> dict:
    """Lets the browser send one file, of a limited size, to one place in the bucket."""
    check_is_on()
    file_type(file_name)
    upload_id = uuid4().hex
    form = s3().generate_presigned_post(
        BUCKET,
        incoming_path(document_id, upload_id),
        Conditions=[["content-length-range", 1, MAX_BYTES]],
        ExpiresIn=UPLOAD_SECONDS,
    )
    return {"upload_id": upload_id, "url": form["url"], "fields": form["fields"]}


def finish_upload(document_id: int, upload_id: str, file_name: str) -> tuple[str, int]:
    """Checks an uploaded file and moves it to its final place. Returns the place and the size."""
    check_is_on()
    extension = file_type(file_name)
    incoming = incoming_path(document_id, upload_id)
    path = f"documents/{document_id}/{uuid4().hex}"

    try:
        file = s3().get_object(Bucket=BUCKET, Key=incoming)
        size = file["ContentLength"]
        is_ok = size <= MAX_BYTES and looks_right(file["Body"].read(), extension)
        if is_ok:
            # only copies the exact file that was just checked
            s3().copy_object(
                Bucket=BUCKET, Key=path, CopySource={"Bucket": BUCKET, "Key": incoming},
                CopySourceIfMatch=file["ETag"], ContentType="application/octet-stream", MetadataDirective="REPLACE",
            )
        s3().delete_object(Bucket=BUCKET, Key=incoming)
    except (BotoCoreError, ClientError) as error:
        logger.error("could not finish an upload: %s", error)
        raise HTTPException(status_code=502, detail="The file didn't arrive. Try again.")

    if not is_ok:
        raise HTTPException(status_code=400, detail=f"This doesn't look like a real {extension} file, so it wasn't saved.")
    return path, size


def download_link(path: str, file_name: str) -> str:
    """A link that works for one minute and always downloads, so a file can't run in the browser."""
    return s3().generate_presigned_url(
        "get_object",
        Params={
            "Bucket": BUCKET,
            "Key": path,
            "ResponseContentDisposition": f"attachment; filename*=UTF-8''{quote(file_name, safe='')}",
            "ResponseCacheControl": "no-store",
        },
        ExpiresIn=DOWNLOAD_SECONDS,
    )


def delete(path: str):
    s3().delete_object(Bucket=BUCKET, Key=path)


def delete_old_files():
    """Deletes the files of deleted documents. If the bucket is down, the next delete tries again."""
    if not is_on():
        return
    with get_connection() as conn:
        paths = [row["file_path"] for row in conn.execute("SELECT * FROM files_to_delete_list()")]
    for path in paths:
        try:
            delete(path)
        except (BotoCoreError, ClientError) as error:
            logger.error("could not delete a file: %s", error)
            return
        with get_connection() as conn:
            conn.execute("SELECT files_to_delete_done(%s)", (path,))
