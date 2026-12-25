from pathlib import Path
from typing import Optional

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models import Driver, User, UserRole

router = APIRouter(prefix="/documents", tags=["Private Documents"])

BASE_BACKEND_DIR = Path(__file__).resolve().parents[3]
PRIVATE_UPLOAD_DIR = BASE_BACKEND_DIR / "private_uploads"
PUBLIC_UPLOAD_DIR = BASE_BACKEND_DIR / "uploads"
PRIVATE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
PUBLIC_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _extract_user_from_request(
    request: Request,
    token: Optional[str],
    db: Session,
) -> User:
    raw_token = token
    if not raw_token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.lower().startswith("bearer "):
            raw_token = auth_header[7:].strip()

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required to access private documents.",
        )

    try:
        payload = decode_access_token(raw_token)
        user_id = int(payload.get("sub"))
    except (jwt.PyJWTError, TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    user = (
        db.query(User)
        .options(joinedload(User.driver_profile).joinedload(Driver.vehicle))
        .filter(User.id == user_id, User.is_active.is_(True))
        .first()
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found.")
    return user


@router.get("/{filename}")
def get_private_document(
    filename: str,
    request: Request,
    token: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    # Prevent path traversal
    if "/" in filename or "\\" in filename or ".." in filename or filename.startswith("."):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid filename.")

    current_user = _extract_user_from_request(request, token, db)

    # Authorization: Admin can view all; Driver can only view their own files
    if current_user.role != UserRole.admin:
        if current_user.role != UserRole.driver or not current_user.driver_profile:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied to private driver document.",
            )
        drv = current_user.driver_profile
        owned_urls = {
            current_user.profile_photo_url or "",
            drv.license_front_photo_url or "",
            drv.license_back_photo_url or "",
            (drv.vehicle.registration_doc_url or "") if drv.vehicle else "",
            (drv.vehicle.vehicle_photo_url or "") if drv.vehicle else "",
        }
        if not any(url.endswith(f"/{filename}") for url in owned_urls):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to access this document.",
            )

    file_path = PRIVATE_UPLOAD_DIR / filename
    if not file_path.is_file():
        # Backwards compatibility for files uploaded before Phase 4
        legacy_path = PUBLIC_UPLOAD_DIR / filename
        if legacy_path.is_file():
            file_path = legacy_path
        else:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    return FileResponse(
        path=str(file_path),
        headers={"Cache-Control": "private, no-store"},
    )
