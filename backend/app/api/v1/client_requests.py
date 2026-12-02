from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.client import Client
from app.models.file import FileObject
from app.models.request import Request, RequestItem
from app.models.user import User
from app.schemas.file import FileResponse
from app.schemas.request import RequestResponse, TextAnswerRequest
from app.services.audit import record
from app.services.file_service import StorageError, build_storage_key, save_upload
from app.services.staff_notify import notify_staff_of_submission

router = APIRouter(prefix="/client", tags=["client"])


def require_client(user: User) -> None:
    if user.role != "client" or not user.client_profile_id:
        raise HTTPException(status_code=403, detail="Client access required")


def client_display_name(db: Session, current_user: User) -> str:
    client = db.get(Client, current_user.client_profile_id) if current_user.client_profile_id else None
    if client and client.full_name.strip():
        return client.full_name.strip()
    return current_user.full_name.strip() or "A client"


@router.get("/requests", response_model=list[RequestResponse])
def list_my_requests(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[Request]:
    require_client(current_user)
    return (
        db.query(Request)
        .options(joinedload(Request.items).joinedload(RequestItem.files))
        .filter(
            Request.client_id == current_user.client_profile_id,
            Request.status != "draft",
        )
        .order_by(Request.created_at.desc())
        .all()
    )


@router.get("/requests/{request_id}", response_model=RequestResponse)
def get_my_request(
    request_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Request:
    require_client(current_user)
    request = (
        db.query(Request)
        .options(joinedload(Request.items).joinedload(RequestItem.files))
        .filter(
            Request.id == request_id,
            Request.client_id == current_user.client_profile_id,
            Request.status != "draft",
        )
        .first()
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found")
    return request


@router.put("/request-items/{item_id}/text", response_model=RequestResponse)
def submit_text_answer(
    item_id: UUID,
    payload: TextAnswerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_client(current_user)

    item = (
        db.query(RequestItem)
        .join(Request)
        .filter(
            RequestItem.id == item_id,
            Request.client_id == current_user.client_profile_id,
            Request.status != "draft",
        )
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    request = db.get(Request, item.request_id)
    if request is None or request.status in ("draft", "canceled", "completed"):
        raise HTTPException(status_code=400, detail="This request is no longer accepting answers")
    if item.item_type != "text":
        raise HTTPException(status_code=400, detail="Item is not a text item")
    if item.status not in ("pending", "rejected"):
        raise HTTPException(status_code=400, detail="Item cannot be edited in current status")

    item.text_value = payload.text_value
    item.status = "submitted"
    item.reviewer_comment = None

    if request.status == "sent":
        request.status = "in_progress"

    record(
        db,
        actor=current_user,
        action="request_item.answered",
        summary=f"Submitted an answer for {item.title} on {request.title}",
        entity_type="request_item",
        entity_id=item.id,
    )
    db.commit()

    notify_staff_of_submission(
        db,
        request=request,
        item=item,
        client_name=client_display_name(db, current_user),
        action="submitted an answer for",
    )

    return (
        db.query(Request)
        .options(joinedload(Request.items).joinedload(RequestItem.files))
        .filter(Request.id == item.request_id)
        .one()
    )


@router.post("/request-items/{item_id}/upload", response_model=FileResponse)
def upload_file(
    item_id: UUID,
    upload: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_client(current_user)

    item = (
        db.query(RequestItem)
        .join(Request)
        .filter(
            RequestItem.id == item_id,
            Request.client_id == current_user.client_profile_id,
            Request.status != "draft",
        )
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    request = db.get(Request, item.request_id)
    if request is None or request.status in ("draft", "canceled", "completed"):
        raise HTTPException(status_code=400, detail="This request is no longer accepting answers")
    if item.item_type != "file":
        raise HTTPException(status_code=400, detail="Item is not a file item")
    if item.status not in ("pending", "rejected"):
        raise HTTPException(status_code=400, detail="Item cannot be uploaded in current status")

    storage_key = build_storage_key(
        current_user.organization_id, item.id, upload.filename or "upload.bin"
    )
    try:
        size = save_upload(storage_key, upload)
    except StorageError:
        raise HTTPException(status_code=502, detail="File could not be stored")

    file_row = FileObject(
        request_item_id=item.id,
        organization_id=current_user.organization_id,
        storage_key=storage_key,
        original_filename=upload.filename or "upload.bin",
        content_type=upload.content_type or "application/octet-stream",
        size_bytes=size,
        uploaded_by_type="client",
    )
    db.add(file_row)

    item.status = "submitted"
    item.reviewer_comment = None

    if request.status == "sent":
        request.status = "in_progress"

    db.flush()
    record(
        db,
        actor=current_user,
        action="request_item.uploaded",
        summary=f"Uploaded {file_row.original_filename} for {item.title} on {request.title}",
        entity_type="file",
        entity_id=file_row.id,
    )
    db.commit()
    db.refresh(file_row)

    notify_staff_of_submission(
        db,
        request=request,
        item=item,
        client_name=client_display_name(db, current_user),
        action="uploaded a file for",
    )
    return file_row