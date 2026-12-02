import logging

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.organization import Organization
from app.models.request import Request, RequestItem
from app.models.user import User
from app.services.mail import EmailDeliveryError, deliver_link

logger = logging.getLogger("uvicorn.error")


def notify_staff_of_submission(
    db: Session,
    *,
    request: Request,
    item: RequestItem,
    client_name: str,
    action: str,
) -> None:
    """Email active firm staff when a client submits. Never blocks the client action."""
    recipients = (
        db.query(User)
        .filter(
            User.organization_id == request.organization_id,
            User.role.in_(("owner", "staff")),
            User.is_active.is_(True),
            User.password_hash.isnot(None),
        )
        .all()
    )
    if not recipients:
        return

    org = db.get(Organization, request.organization_id)
    firm = (org.name if org and org.name else "Your firm").strip() or "Your firm"
    link = f"{settings.FRONTEND_URL.rstrip('/')}/staff/requests"
    subject = f"Client submitted: {request.title}"
    body = (
        f"{client_name} {action} “{item.title}” on “{request.title}” in {firm}.\n\n"
        f"Review it in IntakeFlow:\n{link}\n"
    )

    for member in recipients:
        try:
            deliver_link(
                to=member.email,
                subject=subject,
                body=body,
                link=link,
                log_label=f"Staff notify ({member.email})",
            )
        except EmailDeliveryError:
            logger.info("Staff notify skipped for %s", member.email)
