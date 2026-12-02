from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.request import Request
from app.models.template import Template, TemplateItem
from app.models.user import User
from app.schemas.template import TemplateCreate, TemplateResponse
from app.services.audit import record

router = APIRouter(prefix="/templates", tags=["templates"])


def require_staff(user: User) -> None:
    if user.role not in ("owner", "staff"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff access required",
        )


@router.post("", response_model=TemplateResponse, status_code=status.HTTP_201_CREATED)
def create_template(
    payload: TemplateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Template:
    require_staff(current_user)

    template = Template(
        organization_id=current_user.organization_id,
        name=payload.name,
        description=payload.description,
        created_by=current_user.id,
    )
    db.add(template)
    db.flush()

    for item in payload.items:
        db.add(
            TemplateItem(
                template_id=template.id,
                title=item.title,
                instructions=item.instructions,
                item_type=item.item_type,
                required=item.required,
                sort_order=item.sort_order,
                allowed_extensions=item.allowed_extensions,
                max_size_mb=item.max_size_mb,
            )
        )

    record(
        db,
        actor=current_user,
        action="template.created",
        summary=f"Saved template {template.name}",
        entity_type="template",
        entity_id=template.id,
    )
    db.commit()
    return (
        db.query(Template)
        .options(joinedload(Template.items))
        .filter(Template.id == template.id)
        .one()
    )


@router.get("", response_model=list[TemplateResponse])
def list_templates(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[Template]:
    require_staff(current_user)
    return (
        db.query(Template)
        .options(joinedload(Template.items))
        .filter(Template.organization_id == current_user.organization_id)
        .order_by(Template.created_at.desc())
        .all()
    )


@router.get("/{template_id}", response_model=TemplateResponse)
def get_template(
    template_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Template:
    require_staff(current_user)
    template = (
        db.query(Template)
        .options(joinedload(Template.items))
        .filter(
            Template.id == template_id,
            Template.organization_id == current_user.organization_id,
        )
        .first()
    )
    if template is None:
        raise HTTPException(status_code=404, detail="Template not found")
    return template


@router.put("/{template_id}", response_model=TemplateResponse)
def update_template(
    template_id: UUID,
    payload: TemplateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Template:
    require_staff(current_user)
    template = (
        db.query(Template)
        .options(joinedload(Template.items))
        .filter(
            Template.id == template_id,
            Template.organization_id == current_user.organization_id,
        )
        .first()
    )
    if template is None:
        raise HTTPException(status_code=404, detail="Template not found")

    documents = [item for item in payload.items if item.title.strip()]
    if not documents:
        raise HTTPException(status_code=400, detail="Add at least one document.")

    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name is required")

    template.name = name
    template.description = (payload.description or "").strip() or None
    template.items.clear()
    db.flush()
    for index, item in enumerate(documents):
        template.items.append(
            TemplateItem(
                title=item.title.strip(),
                instructions=(item.instructions or "").strip() or None,
                item_type=item.item_type,
                required=item.required,
                sort_order=index,
                allowed_extensions=item.allowed_extensions,
                max_size_mb=item.max_size_mb,
            )
        )

    record(
        db,
        actor=current_user,
        action="template.updated",
        summary=f"Updated template {template.name}",
        entity_type="template",
        entity_id=template.id,
    )
    db.commit()
    return (
        db.query(Template)
        .options(joinedload(Template.items))
        .filter(Template.id == template.id)
        .one()
    )


@router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_template(
    template_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    require_staff(current_user)
    template = (
        db.query(Template)
        .filter(
            Template.id == template_id,
            Template.organization_id == current_user.organization_id,
        )
        .first()
    )
    if template is None:
        raise HTTPException(status_code=404, detail="Template not found")

    template_name = template.name
    template_id_value = template.id
    db.query(Request).filter(
        Request.template_id == template.id,
        Request.organization_id == current_user.organization_id,
    ).update({Request.template_id: None}, synchronize_session=False)
    db.delete(template)
    record(
        db,
        actor=current_user,
        action="template.deleted",
        summary=f"Deleted template {template_name}",
        entity_type="template",
        entity_id=template_id_value,
    )
    db.commit()