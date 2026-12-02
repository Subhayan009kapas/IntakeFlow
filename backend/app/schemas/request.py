from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.file import FileResponse


class RequestCreate(BaseModel):
    client_id: UUID
    template_id: UUID
    title: str | None = Field(default=None, max_length=200)
    due_at: datetime | None = None


class RequestUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    due_at: datetime | None = None


class RequestItemResponse(BaseModel):
    id: UUID
    title: str
    instructions: str | None
    item_type: str
    required: bool
    sort_order: int
    status: str
    text_value: str | None
    reviewer_comment: str | None
    files: list[FileResponse] = []

    model_config = {"from_attributes": True}


class RequestResponse(BaseModel):
    id: UUID
    organization_id: UUID
    client_id: UUID
    template_id: UUID | None
    title: str
    status: str
    due_at: datetime | None
    reminded_at: datetime | None = None
    sent_at: datetime | None
    client_name: str | None = None
    client_email: str | None = None
    item_count: int = 0
    items: list[RequestItemResponse] = []

    model_config = {"from_attributes": True}


class RequestListResponse(BaseModel):
    items: list[RequestResponse]
    total: int


class RequestSummary(BaseModel):
    open: int
    in_review: int
    sent: int
    completed: int
    

class TextAnswerRequest(BaseModel):
    text_value: str = Field(min_length=1)


class ReviewAction(BaseModel):
    action: str = Field(pattern="^(approve|reject)$")
    comment: str | None = None