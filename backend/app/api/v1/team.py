from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.security import generate_invite_token, hash_invite_token
from app.db.session import get_db
from app.models.organization import Organization
from app.models.user import User
from app.schemas.team import (
    StaffInviteCreate,
    StaffInviteResponse,
    StaffMemberResponse,
    StaffStatusUpdate,
)
from app.services.audit import record
from app.services.mail import EmailDeliveryError, deliver_link

router = APIRouter(prefix="/team", tags=["team"])


def require_staff(user: User) -> None:
    if user.role not in ("owner", "staff"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff access required")


def require_owner(user: User) -> None:
    if user.role != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the owner can manage staff",
        )


def member_payload(user: User) -> dict:
    if not user.is_active:
        status_name = "inactive"
    elif user.password_hash:
        status_name = "active"
    else:
        status_name = "invited"
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "status": status_name,
    }


def get_managed_staff(db: Session, current_user: User, user_id: UUID) -> User:
    member = (
        db.query(User)
        .filter(
            User.id == user_id,
            User.organization_id == current_user.organization_id,
            User.role == "staff",
        )
        .first()
    )
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Staff member not found")
    if member.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change your own team account this way",
        )
    return member


def send_staff_invite(db: Session, actor: User, member: User, *, again: bool) -> bool:
    raw_token = generate_invite_token()
    member.invite_token_hash = hash_invite_token(raw_token)
    member.invite_expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    record(
        db,
        actor=actor,
        action="staff.invited",
        summary=(
            f"Sent another invite to {member.full_name}"
            if again
            else f"Invited {member.full_name} to the team"
        ),
        entity_type="user",
        entity_id=member.id,
    )
    db.commit()

    org = db.get(Organization, actor.organization_id)
    firm = org.name if org else "Your firm"
    link = f"{settings.FRONTEND_URL.rstrip('/')}/accept-invite?token={raw_token}"
    try:
        return deliver_link(
            to=member.email,
            subject="Join your team on IntakeFlow",
            body=(
                f"{firm} invited you to work in IntakeFlow.\n\n"
                f"Set your password:\n{link}\n\n"
                "This link expires in 7 days."
            ),
            link=link,
            log_label="Staff invite link",
        )
    except EmailDeliveryError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Invite saved, but the email could not be sent. Try Invite again.",
        )


@router.get("", response_model=list[StaffMemberResponse])
def list_team(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[dict]:
    require_staff(current_user)
    rows = (
        db.query(User)
        .filter(
            User.organization_id == current_user.organization_id,
            User.role.in_(("owner", "staff")),
        )
        .all()
    )
    rows.sort(key=lambda user: (0 if user.role == "owner" else 1, user.full_name.lower()))
    return [member_payload(user) for user in rows]


@router.post("", response_model=StaffInviteResponse, status_code=status.HTTP_201_CREATED)
def invite_staff(
    payload: StaffInviteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    require_owner(current_user)
    name = payload.full_name.strip()
    if not name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Name is required")
    email = str(payload.email).strip()
    existing = db.query(User).filter(func.lower(User.email) == email.lower()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists",
        )

    member = User(
        organization_id=current_user.organization_id,
        email=email,
        full_name=name,
        password_hash=None,
        role="staff",
        is_active=True,
    )
    db.add(member)
    db.flush()
    emailed = send_staff_invite(db, current_user, member, again=False)
    body = member_payload(member)
    body["emailed"] = emailed
    return body


@router.post("/{user_id}/invite", response_model=StaffInviteResponse)
def resend_staff_invite(
    user_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    require_owner(current_user)
    member = get_managed_staff(db, current_user, user_id)
    if member.password_hash:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This person already joined. They can sign in or use Forgot password.",
        )
    if not member.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Activate this person before sending another invite.",
        )
    emailed = send_staff_invite(db, current_user, member, again=True)
    body = member_payload(member)
    body["emailed"] = emailed
    return body


@router.post("/{user_id}/status", response_model=StaffMemberResponse)
def update_staff_status(
    user_id: UUID,
    payload: StaffStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    require_owner(current_user)
    member = get_managed_staff(db, current_user, user_id)
    if not member.password_hash and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invited people who have not joined yet should be removed instead.",
        )

    member.is_active = payload.is_active
    if not payload.is_active:
        member.invite_token_hash = None
        member.invite_expires_at = None
        member.reset_token_hash = None
        member.reset_expires_at = None

    state = "Activated" if payload.is_active else "Deactivated"
    record(
        db,
        actor=current_user,
        action="staff.status",
        summary=f"{state} {member.full_name}",
        entity_type="user",
        entity_id=member.id,
    )
    db.commit()
    db.refresh(member)
    return member_payload(member)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_staff(
    user_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    require_owner(current_user)
    member = get_managed_staff(db, current_user, user_id)
    if member.password_hash and member.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Deactivate this person first, or remove only pending invites.",
        )

    # Joined staff may own requests/templates — keep history via deactivate only.
    if member.password_hash:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This person already worked in the firm. Keep them deactivated instead of removing.",
        )

    name = member.full_name
    member_id = member.id
    record(
        db,
        actor=current_user,
        action="staff.removed",
        summary=f"Removed invite for {name}",
        entity_type="user",
        entity_id=member_id,
    )
    db.delete(member)
    db.commit()
