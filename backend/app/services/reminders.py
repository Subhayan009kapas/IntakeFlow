import logging
from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.client import Client
from app.models.organization import Organization
from app.models.request import Request
from app.services.audit import record
from app.services.mail import EmailDeliveryError, deliver_link

logger = logging.getLogger("uvicorn.error")

# Draft has not been sent to the client. Completed and canceled are finished.
REMINDABLE_STATUSES = ("sent", "in_progress", "in_review")
# One run at a time, so a reload cannot email the same request twice.
REMINDER_LOCK_KEY = 84261001


def _start_of_today() -> datetime:
    """Local midnight. A request due today is not overdue until the next calendar day."""
    return datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0)


def send_due_reminders(db: Session) -> int:
    """Email each still-open request once, after its due day has passed."""
    locked = db.execute(
        text("SELECT pg_try_advisory_lock(:key)"),
        {"key": REMINDER_LOCK_KEY},
    ).scalar()
    if not locked:
        return 0
    try:
        return _send_locked(db)
    finally:
        db.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": REMINDER_LOCK_KEY})


def _send_locked(db: Session) -> int:
    start_of_today = _start_of_today()
    rows = (
        db.query(Request, Client, Organization)
        .join(Client, Client.id == Request.client_id)
        .join(Organization, Organization.id == Request.organization_id)
        .filter(
            Request.reminded_at.is_(None),
            Request.due_at.is_not(None),
            Request.due_at < start_of_today,
            Request.status.in_(REMINDABLE_STATUSES),
            Client.is_active.is_(True),
        )
        .all()
    )

    sent = 0
    for request, client, org in rows:
        if not client.email or request.due_at is None:
            continue
        due_local = request.due_at.astimezone()
        due_label = f"{due_local.day} {due_local.strftime('%b %Y')}"
        firm = org.name or "Your firm"
        title = request.title.strip()
        link = f"{settings.FRONTEND_URL.rstrip('/')}/client/requests/{request.id}"
        try:
            deliver_link(
                to=client.email,
                subject=f"Reminder: {title} is past due",
                body=(
                    f"{firm} is still waiting on “{title}”.\n\n"
                    f"It was due on {due_label}.\n\n"
                    f"Sign in and open the request:\n{link}\n"
                ),
                link=link,
                log_label="Due reminder",
            )
        except EmailDeliveryError:
            logger.info("Due reminder could not be sent")
            continue
        request.reminded_at = datetime.now(timezone.utc)
        record(
            db,
            actor=None,
            organization_id=request.organization_id,
            action="request.reminded",
            summary=f"Sent a due reminder for {title}",
            entity_type="request",
            entity_id=request.id,
        )
        db.commit()
        sent += 1
    return sent
