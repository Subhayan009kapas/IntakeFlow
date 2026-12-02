from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, noload

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.client import Client
from app.models.organization import Organization
from app.models.request import Request, RequestItem
from app.models.template import Template
from app.models.user import User
from app.services.audit import record
from app.services.mail import EmailDeliveryError, deliver_link
from app.schemas.request import (
    RequestCreate,
    RequestListResponse,
    RequestResponse,
    RequestSummary,
    RequestUpdate,
    ReviewAction,
)

REQUEST_STATUSES = (
    "draft",
    "sent",
    "in_progress",
    "in_review",
    "completed",
    "canceled",
)


def _like(term: str) -> str:
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"

router = APIRouter(prefix="/requests", tags=["requests"])


def require_staff(user: User) -> None:
    if user.role not in ("owner", "staff"):
        raise HTTPException(status_code=403, detail="Staff access required")


@router.post("", response_model=RequestResponse, status_code=status.HTTP_201_CREATED)
def create_request(
    payload: RequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Request:
    require_staff(current_user)

    client = (
        db.query(Client)
        .filter(
            Client.id == payload.client_id,
            Client.organization_id == current_user.organization_id,
        )
        .first()
    )
    if client is None:
        raise HTTPException(status_code=404, detail="Client not found")
    if not client.is_active:
        raise HTTPException(status_code=400, detail="Client is inactive")

    template = (
        db.query(Template)
        .options(joinedload(Template.items))
        .filter(
            Template.id == payload.template_id,
            Template.organization_id == current_user.organization_id,
        )
        .first()
    )
    if template is None:
        raise HTTPException(status_code=404, detail="Template not found")

    request = Request(
        organization_id=current_user.organization_id,
        client_id=client.id,
        template_id=template.id,
        title=payload.title or template.name,
        status="draft",
        due_at=payload.due_at,
        created_by=current_user.id,
    )
    db.add(request)
    db.flush()

    for item in template.items:
        db.add(
            RequestItem(
                request_id=request.id,
                title=item.title,
                instructions=item.instructions,
                item_type=item.item_type,
                required=item.required,
                sort_order=item.sort_order,
                status="pending",
            )
        )

    record(
        db,
        actor=current_user,
        action="request.created",
        summary=f"Created request {request.title}",
        entity_type="request",
        entity_id=request.id,
    )
    db.commit()
    return (
        db.query(Request)
        .options(joinedload(Request.items))
        .filter(Request.id == request.id)
        .one()
    )


@router.post("/{request_id}/send", response_model=RequestResponse)
def send_request(
    request_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Request:
    require_staff(current_user)

    request = (
        db.query(Request)
        .options(joinedload(Request.items))
        .filter(
            Request.id == request_id,
            Request.organization_id == current_user.organization_id,
        )
        .first()
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found")
    # draft = first send; sent = allow emailing the client again
    if request.status not in ("draft", "sent"):
        raise HTTPException(status_code=400, detail="Request cannot be sent from current status")

    client = (
        db.query(Client)
        .filter(
            Client.id == request.client_id,
            Client.organization_id == current_user.organization_id,
        )
        .first()
    )
    if client is None or not client.email:
        raise HTTPException(status_code=400, detail="Client email is required to send this request")

    org = (
        db.query(Organization)
        .filter(Organization.id == current_user.organization_id)
        .first()
    )
    firm = (org.name if org and org.name else "Your firm").strip() or "Your firm"
    title = request.title.strip()
    link = f"{settings.FRONTEND_URL.rstrip('/')}/client/requests/{request.id}"
    try:
        deliver_link(
            to=client.email,
            subject=f"New document request: {title}",
            body=(
                f"{firm} sent you a document request in IntakeFlow: “{title}”.\n\n"
                f"Sign in and open it here:\n{link}\n"
            ),
            link=link,
            log_label="Request sent",
        )
    except EmailDeliveryError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Request was not sent because the email could not be delivered. Try Send again.",
        )

    request.status = "sent"
    request.sent_at = datetime.now(timezone.utc)
    record(
        db,
        actor=current_user,
        action="request.sent",
        summary=f"Sent request {request.title}",
        entity_type="request",
        entity_id=request.id,
    )
    db.commit()
    db.refresh(request)
    return request


@router.patch("/{request_id}", response_model=RequestResponse)
def update_request(
    request_id: UUID,
    payload: RequestUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Request:
    require_staff(current_user)

    request = (
        db.query(Request)
        .options(joinedload(Request.items))
        .filter(
            Request.id == request_id,
            Request.organization_id == current_user.organization_id,
        )
        .first()
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if request.status in ("completed", "canceled"):
        raise HTTPException(
            status_code=400,
            detail="Completed or canceled requests cannot be edited",
        )

    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Title is required")

    request.title = title
    request.due_at = payload.due_at
    record(
        db,
        actor=current_user,
        action="request.updated",
        summary=f"Updated request {request.title}",
        entity_type="request",
        entity_id=request.id,
    )
    db.commit()
    db.refresh(request)
    return request


@router.post("/{request_id}/cancel", response_model=RequestResponse)
def cancel_request(
    request_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Request:
    require_staff(current_user)

    request = (
        db.query(Request)
        .options(joinedload(Request.items))
        .filter(
            Request.id == request_id,
            Request.organization_id == current_user.organization_id,
        )
        .first()
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if request.status in ("completed", "canceled"):
        raise HTTPException(status_code=400, detail="Request cannot be canceled from current status")

    request.status = "canceled"
    record(
        db,
        actor=current_user,
        action="request.canceled",
        summary=f"Canceled request {request.title}",
        entity_type="request",
        entity_id=request.id,
    )
    db.commit()
    db.refresh(request)
    return request


@router.get("", response_model=RequestListResponse)
def list_requests(
    q: str | None = Query(default=None, max_length=200),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    require_staff(current_user)
    status_name = (status_filter or "").strip() or None
    if status_name and status_name not in REQUEST_STATUSES:
        raise HTTPException(status_code=400, detail="Unknown status")

    filters = [Request.organization_id == current_user.organization_id]
    if status_name:
        filters.append(Request.status == status_name)
    term = (q or "").strip()
    if term:
        pattern = _like(term)
        filters.append(
            or_(
                Request.title.ilike(pattern, escape="\\"),
                Client.full_name.ilike(pattern, escape="\\"),
                Client.email.ilike(pattern, escape="\\"),
                Client.company_name.ilike(pattern, escape="\\"),
            )
        )

    total = (
        db.query(func.count(Request.id))
        .select_from(Request)
        .join(Client, Client.id == Request.client_id)
        .filter(*filters)
        .scalar()
    )
    rows = (
        db.query(Request, Client.full_name, Client.email)
        .join(Client, Client.id == Request.client_id)
        .options(noload(Request.items))
        .filter(*filters)
        .order_by(Request.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    ids = [request.id for request, _, _ in rows]
    item_counts = {}
    if ids:
        counted = (
            db.query(RequestItem.request_id, func.count(RequestItem.id))
            .filter(RequestItem.request_id.in_(ids))
            .group_by(RequestItem.request_id)
            .all()
        )
        item_counts = {request_id: count for request_id, count in counted}

    items = []
    for request, client_name, client_email in rows:
        request.client_name = client_name
        request.client_email = client_email
        request.item_count = item_counts.get(request.id, 0)
        items.append(request)
    return {"items": items, "total": total or 0}


@router.get("/summary", response_model=RequestSummary)
def request_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    require_staff(current_user)
    rows = (
        db.query(Request.status, func.count(Request.id))
        .filter(Request.organization_id == current_user.organization_id)
        .group_by(Request.status)
        .all()
    )
    counts = {name: 0 for name in REQUEST_STATUSES}
    for status_name, count in rows:
        if status_name in counts:
            counts[status_name] = count
    open_count = sum(
        count for name, count in counts.items() if name not in ("completed", "canceled")
    )
    return {
        "open": open_count,
        "in_review": counts["in_review"],
        "sent": counts["sent"],
        "completed": counts["completed"],
    }


@router.get("/{request_id}", response_model=RequestResponse)
def get_request(
    request_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Request:
    require_staff(current_user)
    request = (
        db.query(Request)
        .options(joinedload(Request.items).joinedload(RequestItem.files))
        .filter(
            Request.id == request_id,
            Request.organization_id == current_user.organization_id,
        )
        .first()
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Request not found")
    return request


@router.post("/items/{item_id}/review", response_model=RequestResponse)
def review_item(
    item_id: UUID,
    payload: ReviewAction,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_staff(current_user)

    item = (
        db.query(RequestItem)
        .join(Request)
        .filter(
            RequestItem.id == item_id,
            Request.organization_id == current_user.organization_id,
        )
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    request = db.get(Request, item.request_id)
    if request is None or request.status in ("canceled", "completed"):
        raise HTTPException(status_code=400, detail="Request is closed")
    if item.status != "submitted":
        raise HTTPException(status_code=400, detail="Only submitted items can be reviewed")

    if payload.action == "approve":
        item.status = "approved"
    else:
        if not payload.comment:
            raise HTTPException(status_code=400, detail="Comment required when rejecting")
        item.status = "rejected"

    item.reviewer_comment = payload.comment
    item.reviewed_by = current_user.id
    item.reviewed_at = datetime.now(timezone.utc)

    if request:
        items = (
            db.query(RequestItem).filter(RequestItem.request_id == request.id).all()
        )
        if any(i.status == "submitted" for i in items):
            request.status = "in_review"
        elif all((not i.required) or i.status == "approved" for i in items):
            request.status = "completed"
            request.completed_at = datetime.now(timezone.utc)
        else:
            request.status = "in_progress"

    verb = "Approved" if payload.action == "approve" else "Rejected"
    record(
        db,
        actor=current_user,
        action=f"request_item.{payload.action}",
        summary=f"{verb} {item.title} on {request.title}",
        entity_type="request_item",
        entity_id=item.id,
    )
    db.commit()

    return (
        db.query(Request)
        .options(joinedload(Request.items).joinedload(RequestItem.files))
        .filter(Request.id == item.request_id)
        .one()
    )