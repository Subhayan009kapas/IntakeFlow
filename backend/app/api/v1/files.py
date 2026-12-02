from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.file import FileObject
from app.models.request import Request, RequestItem
from app.models.user import User
from app.services.file_service import StoredFileMissing, download_response

router = APIRouter(prefix="/files", tags=["files"])


@router.get("/{file_id}/download")
def download_file(
    file_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    file_row = db.get(FileObject, file_id)
    if file_row is None:
        raise HTTPException(status_code=404, detail="File not found")

    # Staff: same org. Client: must own the request item.
    if current_user.role in ("owner", "staff"):
        if file_row.organization_id != current_user.organization_id:
            raise HTTPException(status_code=404, detail="File not found")
    elif current_user.role == "client":
        item = (
            db.query(RequestItem)
            .join(Request)
            .filter(
                RequestItem.id == file_row.request_item_id,
                Request.client_id == current_user.client_profile_id,
            )
            .first()
        )
        if item is None:
            raise HTTPException(status_code=404, detail="File not found")
    else:
        raise HTTPException(status_code=403, detail="Not allowed")

    try:
        return download_response(
            file_row.storage_key,
            file_row.original_filename,
            file_row.content_type,
        )
    except StoredFileMissing:
        raise HTTPException(status_code=404, detail="File missing")