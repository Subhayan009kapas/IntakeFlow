import logging
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from starlette.responses import Response

from app.core.config import settings

logger = logging.getLogger("uvicorn.error")


class StoredFileMissing(Exception):
    pass


class StorageError(Exception):
    pass


def s3_configured() -> bool:
    return bool(settings.AWS_S3_BUCKET.strip())


def build_storage_key(organization_id: uuid.UUID, request_item_id: uuid.UUID, filename: str) -> str:
    safe_name = Path(filename).name.replace(" ", "_")
    return f"{organization_id}/{request_item_id}/{uuid.uuid4()}_{safe_name}"


def _s3():
    import boto3

    kwargs = {}
    if settings.AWS_S3_REGION.strip():
        kwargs["region_name"] = settings.AWS_S3_REGION.strip()
    if settings.AWS_ACCESS_KEY_ID.strip() and settings.AWS_SECRET_ACCESS_KEY.strip():
        kwargs["aws_access_key_id"] = settings.AWS_ACCESS_KEY_ID.strip()
        kwargs["aws_secret_access_key"] = settings.AWS_SECRET_ACCESS_KEY.strip()
    return boto3.client("s3", **kwargs)


def save_upload(storage_key: str, upload: UploadFile) -> int:
    """Save the upload and return its size in bytes."""
    upload.file.seek(0, 2)
    size = upload.file.tell()
    upload.file.seek(0)

    if s3_configured():
        try:
            _s3().upload_fileobj(
                upload.file,
                settings.AWS_S3_BUCKET.strip(),
                storage_key,
                ExtraArgs={"ContentType": upload.content_type or "application/octet-stream"},
            )
        except Exception as exc:
            logger.info("S3 upload failed: %s", type(exc).__name__)
            raise StorageError("File could not be stored") from exc
        return size

    dest = Path(settings.UPLOAD_DIR) / storage_key
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as out:
        while True:
            chunk = upload.file.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
    return size


def resolve_path(storage_key: str) -> Path:
    return Path(settings.UPLOAD_DIR) / storage_key


def delete_stored_file(storage_key: str) -> None:
    if s3_configured():
        try:
            _s3().delete_object(Bucket=settings.AWS_S3_BUCKET.strip(), Key=storage_key)
        except Exception as exc:
            logger.info("S3 delete failed: %s", type(exc).__name__)

    root = Path(settings.UPLOAD_DIR).resolve()
    path = (root / storage_key).resolve()
    if path.is_relative_to(root):
        path.unlink(missing_ok=True)


def _local_path(storage_key: str) -> Path | None:
    root = Path(settings.UPLOAD_DIR).resolve()
    path = (root / storage_key).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        return None
    return path


def download_response(storage_key: str, filename: str, content_type: str) -> Response:
    """Stream a stored file. S3 is used when a bucket is set, then the local disk."""
    if s3_configured():
        try:
            obj = _s3().get_object(Bucket=settings.AWS_S3_BUCKET.strip(), Key=storage_key)
        except Exception as exc:
            code = ""
            response = getattr(exc, "response", None)
            if isinstance(response, dict):
                code = response.get("Error", {}).get("Code", "")
            if code not in ("NoSuchKey", "404", "NotFound"):
                logger.info("S3 download failed: %s", type(exc).__name__)
            local = _local_path(storage_key)
            if local is None:
                raise StoredFileMissing from exc
            return FileResponse(path=local, filename=filename, media_type=content_type)
        safe_name = quote(filename.replace("\r", "").replace("\n", ""))
        return StreamingResponse(
            obj["Body"].iter_chunks(),
            media_type=content_type or "application/octet-stream",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{safe_name}"},
        )

    local = _local_path(storage_key)
    if local is None:
        raise StoredFileMissing
    return FileResponse(path=local, filename=filename, media_type=content_type)
