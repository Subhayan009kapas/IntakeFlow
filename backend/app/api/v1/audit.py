from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.audit import AuditEvent
from app.models.user import User
from app.schemas.audit import AuditListResponse

router = APIRouter(prefix="/audit", tags=["audit"])


def require_staff(user: User) -> None:
    if user.role not in ("owner", "staff"):
        raise HTTPException(status_code=403, detail="Staff access required")


@router.get("", response_model=AuditListResponse)
def list_audit(
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    require_staff(current_user)
    filters = [AuditEvent.organization_id == current_user.organization_id]
    total = db.query(func.count(AuditEvent.id)).filter(*filters).scalar()
    items = (
        db.query(AuditEvent)
        .filter(*filters)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return {"items": items, "total": total or 0}
