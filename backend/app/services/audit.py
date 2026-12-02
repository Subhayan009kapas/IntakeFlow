from uuid import UUID

from sqlalchemy.orm import Session

from app.models.audit import AuditEvent
from app.models.user import User


def record(
    db: Session,
    *,
    actor: User | None,
    action: str,
    summary: str,
    entity_type: str | None = None,
    entity_id: UUID | None = None,
    organization_id: UUID | None = None,
) -> None:
    """Add one activity row. The caller commits it with the change it describes."""
    org_id = organization_id or (actor.organization_id if actor else None)
    if org_id is None:
        return
    db.add(
        AuditEvent(
            organization_id=org_id,
            actor_id=actor.id if actor else None,
            actor_name=actor.full_name if actor else "IntakeFlow",
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            summary=summary[:500],
        )
    )
