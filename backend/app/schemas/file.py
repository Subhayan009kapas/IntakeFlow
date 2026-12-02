from uuid import UUID

from pydantic import BaseModel


class FileResponse(BaseModel):
    id: UUID
    request_item_id: UUID
    original_filename: str
    content_type: str
    size_bytes: int

    model_config = {"from_attributes": True}