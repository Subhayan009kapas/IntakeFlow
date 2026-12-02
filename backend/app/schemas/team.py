from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class StaffInviteCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=200)
    email: EmailStr


class StaffMemberResponse(BaseModel):
    id: UUID
    full_name: str
    email: EmailStr
    role: str
    status: str


class StaffInviteResponse(StaffMemberResponse):
    emailed: bool


class StaffStatusUpdate(BaseModel):
    is_active: bool
