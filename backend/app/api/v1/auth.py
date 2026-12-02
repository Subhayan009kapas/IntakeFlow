import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.config import settings
from app.core.security import (
    create_access_token,
    generate_invite_token,
    hash_invite_token,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.services.mail import EmailDeliveryError, deliver_link, smtp_configured
from app.models.client import Client
from app.services.audit import record
from app.models.organization import Organization
from app.models.user import User
from app.models.organization import Organization
from app.schemas.auth import OrganizationUpdate, OrganizationResponse
from app.schemas.auth import (
    AcceptInviteRequest,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ProfileUpdate,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserResponse,
)

logger = logging.getLogger("uvicorn.error")

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )

    org = Organization(name=payload.organization_name)
    db.add(org)
    db.flush()  # get org.id before commit

    user = User(
        organization_id=org.id,
        email=payload.email,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        role="owner",
        is_active=True,
    )
    db.add(user)
    db.flush()
    record(
        db,
        actor=user,
        action="account.created",
        summary=f"Created the firm {org.name}",
        entity_type="organization",
        entity_id=org.id,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(
        {
            "sub": str(user.id),
            "role": user.role,
            "organization_id": str(user.organization_id),
        }
    )
    return TokenResponse(access_token=token, role=user.role)


@router.post("/login", response_model=TokenResponse)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> TokenResponse:
    # Swagger "username" field = email
    user = db.query(User).filter(User.email == form_data.username).first()
    if user is None or not user.password_hash:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User is inactive",
        )

    token = create_access_token(
        {
            "sub": str(user.id),
            "role": user.role,
            "organization_id": str(user.organization_id),
        }
    )
    return TokenResponse(access_token=token, role=user.role)


@router.post("/accept-invite")
def accept_invite(payload: AcceptInviteRequest, db: Session = Depends(get_db)):
    token_hash = hash_invite_token(payload.token)

    user = (
        db.query(User)
        .filter(
            User.role.in_(("client", "staff")),
            User.invite_token_hash == token_hash,
        )
        .first()
    )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid invite token",
        )

    if user.invite_expires_at is None or user.invite_expires_at < datetime.now(
        timezone.utc
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invite token expired",
        )

    user.password_hash = hash_password(payload.password)
    user.invite_token_hash = None
    user.invite_expires_at = None

    if user.client_profile_id:
        client = db.get(Client, user.client_profile_id)
        if client:
            client.invite_status = "active"

    record(
        db,
        actor=user,
        action="account.invite_accepted",
        summary=f"{user.full_name} set a password and joined",
        entity_type="user",
        entity_id=user.id,
    )
    db.commit()

    return {"message": "Password set. You can log in."}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not current_user.password_hash or not verify_password(
        payload.current_password, current_user.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Choose a different password",
        )

    current_user.password_hash = hash_password(payload.new_password)
    current_user.reset_token_hash = None
    current_user.reset_expires_at = None
    record(
        db,
        actor=current_user,
        action="account.password_changed",
        summary=f"{current_user.full_name} changed their password",
        entity_type="user",
        entity_id=current_user.id,
    )
    db.commit()
    return {"message": "Password updated."}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    token_hash = hash_invite_token(payload.token)
    user = db.query(User).filter(User.reset_token_hash == token_hash).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid reset token",
        )
    if user.reset_expires_at is None or user.reset_expires_at < datetime.now(
        timezone.utc
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset token expired",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User is inactive",
        )

    user.password_hash = hash_password(payload.password)
    user.reset_token_hash = None
    user.reset_expires_at = None
    record(
        db,
        actor=user,
        action="account.password_reset",
        summary=f"{user.full_name} reset their password",
        entity_type="user",
        entity_id=user.id,
    )
    db.commit()
    return {"message": "Password updated. You can log in."}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Same reply for every email, so the page does not reveal who has an account."""
    if smtp_configured():
        message = "If an account exists for that email, a reset link was sent. It expires in 24 hours."
    else:
        message = (
            "If an account exists for that email, a reset link is in the API terminal. "
            "It expires in 24 hours."
        )
    user = (
        db.query(User)
        .filter(func.lower(User.email) == str(payload.email).lower())
        .first()
    )
    if user is None or not user.is_active or not user.password_hash:
        logger.info("Password reset: no active account with a password for that email.")
        return {"message": message}

    raw_token = generate_invite_token()
    user.reset_token_hash = hash_invite_token(raw_token)
    user.reset_expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
    record(
        db,
        actor=user,
        action="account.password_reset_requested",
        summary=f"{user.full_name} requested a password reset",
        entity_type="user",
        entity_id=user.id,
    )
    db.commit()

    link = f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw_token}"
    try:
        deliver_link(
            to=user.email,
            subject="Reset your IntakeFlow password",
            body=(
                "Set a new password:\n"
                f"{link}\n\n"
                "This link expires in 24 hours. If you did not ask for this, you can ignore it."
            ),
            link=link,
            log_label="Password reset link",
        )
    except EmailDeliveryError:
        logger.info("Password reset email could not be sent.")
    return {"message": message}


@router.get("/me", response_model=UserResponse)
def me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> User:
    name = payload.full_name.strip()
    if not name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Name is required"
        )

    current_user.full_name = name
    if current_user.role == "client" and current_user.client_profile_id:
        client = db.get(Client, current_user.client_profile_id)
        if client is not None:
            client.full_name = name
    record(
        db,
        actor=current_user,
        action="account.profile_updated",
        summary=f"{name} updated their name",
        entity_type="user",
        entity_id=current_user.id,
    )
    db.commit()
    db.refresh(current_user)
    return current_user


@router.get("/organization", response_model=OrganizationResponse)
def get_organization(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Organization:
    if current_user.role not in ("owner", "staff"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Staff access required"
        )
    org = db.get(Organization, current_user.organization_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found"
        )
    return org


@router.patch("/organization", response_model=OrganizationResponse)
def update_organization(
    payload: OrganizationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Organization:
    if current_user.role != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the owner can update the firm name",
        )
    org = db.get(Organization, current_user.organization_id)
    if org is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found"
        )

    name = payload.name.strip()
    if not name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Name is required"
        )

    org.name = name
    record(
        db,
        actor=current_user,
        action="organization.updated",
        summary=f"Updated firm name to {name}",
        entity_type="organization",
        entity_id=org.id,
    )
    db.commit()
    db.refresh(org)
    return org
