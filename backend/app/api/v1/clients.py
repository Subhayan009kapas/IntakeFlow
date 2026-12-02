from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.client import Client
from app.models.file import FileObject
from app.models.request import Request, RequestItem
from app.models.user import User
from app.schemas.client import ClientCreate, ClientListResponse, ClientResponse
from datetime import datetime, timedelta, timezone

from app.core.config import settings
from app.core.security import generate_invite_token, hash_invite_token
from app.models.organization import Organization
from app.services.mail import EmailDeliveryError, deliver_link
from app.schemas.client import (
    ClientCreate,
    ClientListResponse,
    ClientResponse,
    ClientStatusUpdate,
    ClientUpdate,
    InviteResponse,
)
from app.services.audit import record
from app.services.file_service import delete_stored_file


def _like(term: str) -> str:
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"

router = APIRouter(prefix="/clients", tags=["clients"])


def require_staff(user: User) -> None:
    if user.role not in ("owner", "staff"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff access required",
        )


@router.post("", response_model=ClientResponse, status_code=status.HTTP_201_CREATED)
def create_client(
    payload: ClientCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Client:
    require_staff(current_user)

    existing = (
        db.query(Client)
        .filter(
            Client.organization_id == current_user.organization_id,
            Client.email == payload.email,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Client with this email already exists in your organization",
        )

    client = Client(
        organization_id=current_user.organization_id,
        email=payload.email,
        full_name=payload.full_name,
        company_name=payload.company_name,
        invite_status="not_invited",
        is_active=True,
    )
    db.add(client)
    db.flush()
    record(
        db,
        actor=current_user,
        action="client.created",
        summary=f"Added client {client.full_name}",
        entity_type="client",
        entity_id=client.id,
    )
    db.commit()
    db.refresh(client)
    return client


@router.get("", response_model=ClientListResponse)
def list_clients(
    q: str | None = Query(default=None, max_length=200),
    is_active: bool | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    require_staff(current_user)
    filters = [Client.organization_id == current_user.organization_id]
    if is_active is not None:
        filters.append(Client.is_active == is_active)
    term = (q or "").strip()
    if term:
        pattern = _like(term)
        filters.append(
            or_(
                Client.full_name.ilike(pattern, escape="\\"),
                Client.email.ilike(pattern, escape="\\"),
                Client.company_name.ilike(pattern, escape="\\"),
            )
        )

    base = db.query(Client).filter(*filters)
    total = base.count()
    if term:
        order = (Client.full_name.asc(), Client.email.asc())
    else:
        order = (Client.created_at.desc(),)
    items = base.order_by(*order).offset(offset).limit(limit).all()
    return {"items": items, "total": total}


@router.get("/{client_id}", response_model=ClientResponse)
def get_client(
    client_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Client:
    require_staff(current_user)
    client = (
        db.query(Client)
        .filter(
            Client.id == client_id,
            Client.organization_id == current_user.organization_id,
        )
        .first()
    )
    if client is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
    return client


@router.post("/{client_id}/invite", response_model=InviteResponse)
def invite_client(
    client_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InviteResponse:
    require_staff(current_user)

    client = (
        db.query(Client)
        .filter(
            Client.id == client_id,
            Client.organization_id == current_user.organization_id,
        )
        .first()
    )
    if client is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
    if not client.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Activate the client before sending an invite",
        )

    if client.invite_status == "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Client already accepted invite",
        )

    raw_token = generate_invite_token()
    token_hash = hash_invite_token(raw_token)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)

    if client.user_id:
        user = db.get(User, client.user_id)
        if user is None:
            raise HTTPException(status_code=500, detail="Linked user missing")
        user.invite_token_hash = token_hash
        user.invite_expires_at = expires_at
    else:
        # Email must be unique in users table
        existing_user = db.query(User).filter(User.email == client.email).first()
        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A user with this email already exists",
            )

        user = User(
            organization_id=current_user.organization_id,
            email=client.email,
            full_name=client.full_name,
            password_hash=None,
            role="client",
            is_active=True,
            client_profile_id=client.id,
            invite_token_hash=token_hash,
            invite_expires_at=expires_at,
        )
        db.add(user)
        db.flush()
        client.user_id = user.id

    client.invite_status = "invited"
    record(
        db,
        actor=current_user,
        action="client.invited",
        summary=f"Invited {client.full_name}",
        entity_type="client",
        entity_id=client.id,
    )
    db.commit()

    org = db.get(Organization, current_user.organization_id)
    firm = org.name if org else "Your firm"
    link = f"{settings.FRONTEND_URL.rstrip('/')}/accept-invite?token={raw_token}"
    try:
        emailed = deliver_link(
            to=client.email,
            subject="Set your IntakeFlow password",
            body=(
                f"{firm} asked you to submit documents in IntakeFlow.\n\n"
                f"Set your password:\n{link}\n\n"
                "This link expires in 7 days."
            ),
            link=link,
            log_label="Invite link",
        )
    except EmailDeliveryError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Invite saved, but the email could not be sent. Try Invite again.",
        )

    return InviteResponse(
        client_id=client.id,
        invite_status=client.invite_status,
        email_sent_to=client.email,
        emailed=emailed,
    )


@router.patch("/{client_id}", response_model=ClientResponse)
def update_client(
    client_id: UUID,
    payload: ClientUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Client:
    require_staff(current_user)
    client = (
        db.query(Client)
        .filter(
            Client.id == client_id,
            Client.organization_id == current_user.organization_id,
        )
        .first()
    )
    if client is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")

    name = payload.full_name.strip()
    if not name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Name is required")
    company = (payload.company_name or "").strip() or None

    client.full_name = name
    client.company_name = company
    if client.user_id:
        user = db.get(User, client.user_id)
        if user is not None and user.role == "client":
            user.full_name = name
    record(
        db,
        actor=current_user,
        action="client.updated",
        summary=f"Updated client {name}",
        entity_type="client",
        entity_id=client.id,
    )
    db.commit()
    db.refresh(client)
    return client


@router.post("/{client_id}/status", response_model=ClientResponse)
def set_client_status(
    client_id: UUID,
    payload: ClientStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Client:
    require_staff(current_user)
    client = (
        db.query(Client)
        .filter(
            Client.id == client_id,
            Client.organization_id == current_user.organization_id,
        )
        .first()
    )
    if client is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")

    client.is_active = payload.is_active
    if client.user_id:
        user = db.get(User, client.user_id)
        if user is not None and user.role == "client":
            user.is_active = payload.is_active
    state = "Activated" if payload.is_active else "Deactivated"
    record(
        db,
        actor=current_user,
        action="client.status",
        summary=f"{state} {client.full_name}",
        entity_type="client",
        entity_id=client.id,
    )
    db.commit()
    db.refresh(client)
    return client


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_client(
    client_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    require_staff(current_user)
    client = (
        db.query(Client)
        .filter(
            Client.id == client_id,
            Client.organization_id == current_user.organization_id,
        )
        .first()
    )
    if client is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")

    client_name = client.full_name
    client_id = client.id
    file_rows = (
        db.query(FileObject)
        .join(RequestItem, FileObject.request_item_id == RequestItem.id)
        .join(Request, RequestItem.request_id == Request.id)
        .filter(
            Request.client_id == client.id,
            Request.organization_id == current_user.organization_id,
        )
        .all()
    )
    storage_keys = [row.storage_key for row in file_rows]
    for row in file_rows:
        db.delete(row)

    requests = (
        db.query(Request)
        .filter(
            Request.client_id == client.id,
            Request.organization_id == current_user.organization_id,
        )
        .all()
    )
    for request in requests:
        db.delete(request)
    db.flush()

    user = db.get(User, client.user_id) if client.user_id else None
    client.user_id = None
    if user is not None:
        user.client_profile_id = None
    db.flush()
    if user is not None and user.role == "client":
        db.delete(user)
    db.delete(client)
    record(
        db,
        actor=current_user,
        action="client.deleted",
        summary=f"Deleted client {client_name}",
        entity_type="client",
        entity_id=client_id,
    )
    db.commit()

    for storage_key in storage_keys:
        delete_stored_file(storage_key)