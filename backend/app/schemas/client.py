from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class ClientCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=200)
    company_name: str | None = Field(default=None, max_length=200)


class ClientResponse(BaseModel):
    id: UUID
    organization_id: UUID
    email: EmailStr
    full_name: str
    company_name: str | None
    invite_status: str
    is_active: bool
    user_id: UUID | None

    model_config = {"from_attributes": True}


class ClientListResponse(BaseModel):
    items: list[ClientResponse]
    total: int


class ClientStatusUpdate(BaseModel):
    is_active: bool


class ClientUpdate(BaseModel):
    full_name: str = Field(min_length=1, max_length=200)
    company_name: str | None = Field(default=None, max_length=200)


class InviteResponse(BaseModel):
    client_id: UUID
    invite_status: str
    email_sent_to: EmailStr
    emailed: bool