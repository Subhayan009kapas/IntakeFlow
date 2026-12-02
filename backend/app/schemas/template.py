from uuid import UUID

from pydantic import BaseModel, Field


class TemplateItemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    instructions: str | None = None
    item_type: str = Field(pattern="^(file|text)$")
    required: bool = True
    sort_order: int = 0
    allowed_extensions: str | None = None
    max_size_mb: int | None = None


class TemplateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    items: list[TemplateItemCreate] = Field(default_factory=list)


class TemplateItemResponse(BaseModel):
    id: UUID
    title: str
    instructions: str | None
    item_type: str
    required: bool
    sort_order: int
    allowed_extensions: str | None
    max_size_mb: int | None

    model_config = {"from_attributes": True}


class TemplateResponse(BaseModel):
    id: UUID
    organization_id: UUID
    name: str
    description: str | None
    created_by: UUID
    items: list[TemplateItemResponse] = []

    model_config = {"from_attributes": True}
