from datetime import date
from pathlib import Path
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models import (
    ApprovalStatus,
    Driver,
    DriverLocation,
    User,
    UserRole,
    Vehicle,
    VehicleType,
)
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.services.booking_service import validate_license_for_vehicle

router = APIRouter(prefix="/auth", tags=["Authentication"])

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads"
PRIVATE_UPLOAD_DIR = Path(__file__).resolve().parents[3] / "private_uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
PRIVATE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
MAX_FILE_BYTES = 10 * 1024 * 1024  # 10 MB


async def save_upload_file(
    upload: Optional[UploadFile],
    prefix: str,
    private: bool = False,
) -> Optional[str]:
    if not upload or not upload.filename:
        return None
    ext = Path(upload.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: jpg, jpeg, png, webp, pdf.",
        )
    content = await upload.read()
    if not content:
        return None
    if len(content) > MAX_FILE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file exceeds the 10 MB limit.",
        )
    filename = f"{prefix}_{uuid.uuid4().hex}{ext}"
    target_dir = PRIVATE_UPLOAD_DIR if private else UPLOAD_DIR
    dest = target_dir / filename
    dest.write_bytes(content)
    return f"/api/documents/{filename}" if private else f"/uploads/{filename}"


def parse_optional_date(val: Optional[str], field_label: str) -> Optional[date]:
    if not val or not val.strip():
        return None
    try:
        return date.fromisoformat(val.strip())
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid date format for {field_label}. Expected YYYY-MM-DD.",
        )


def build_user_response(user: User) -> UserResponse:
    driver = user.driver_profile
    return UserResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        address=user.address,
        profile_photo_url=user.profile_photo_url,
        role=user.role,
        is_active=user.is_active,
        created_at=user.created_at,
        driver_id=driver.id if driver else None,
        driver_approval_status=driver.approval_status if driver else None,
        driver_is_online=driver.is_online if driver else None,
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if payload.role == UserRole.admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin accounts cannot be self-registered.",
        )

    phone_clean = payload.phone.strip()
    email_clean = payload.email.lower().strip() if payload.email else None

    filters = [User.phone == phone_clean]
    if email_clean:
        filters.append(User.email == email_clean)

    existing = db.query(User).filter(or_(*filters)).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email or phone number already exists.",
        )

    user = User(
        full_name=payload.full_name.strip(),
        email=email_clean,
        phone=phone_clean,
        address=payload.address.strip() if payload.address else None,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    db.flush()

    if payload.role == UserRole.driver:
        driver = Driver(
            user_id=user.id,
            license_number=payload.license_number.strip() if payload.license_number else None,
            approval_status=ApprovalStatus.pending,
            is_online=False,
        )
        db.add(driver)
        db.flush()
        location = DriverLocation(
            driver_id=driver.id,
            latitude=18.9429,
            longitude=96.4341,
        )
        db.add(location)

    db.commit()
    user = db.query(User).options(joinedload(User.driver_profile)).filter(User.id == user.id).first()

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return TokenResponse(access_token=token, user=build_user_response(user))


@router.post("/register-driver", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register_driver_full(
    # Step A: Personal Information
    full_name: str = Form(..., min_length=2, max_length=120),
    phone: str = Form(..., min_length=6, max_length=30),
    password: str = Form(..., min_length=6, max_length=128),
    email: Optional[str] = Form(default=None),
    address: str = Form(..., min_length=2, max_length=255),
    profile_photo: Optional[UploadFile] = File(default=None),
    # Step B: Driving License Information
    license_type: str = Form(..., min_length=1, max_length=50),
    license_number: str = Form(..., min_length=3, max_length=80),
    license_issue_date: Optional[str] = Form(default=None),
    license_expiry_date: Optional[str] = Form(default=None),
    license_front_photo: Optional[UploadFile] = File(default=None),
    license_back_photo: Optional[UploadFile] = File(default=None),
    # Step C: Vehicle Information
    vehicle_type_id: int = Form(...),
    vehicle_model: str = Form(..., min_length=2, max_length=80),
    plate_number: str = Form(..., min_length=3, max_length=40),
    vehicle_brand: Optional[str] = Form(default=""),
    vehicle_color: Optional[str] = Form(default=""),
    vehicle_registration_doc: Optional[UploadFile] = File(default=None),
    vehicle_photo: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
):
    phone_clean = phone.strip()
    email_clean = email.lower().strip() if email and email.strip() else None
    plate_clean = plate_number.strip().upper()

    filters = [User.phone == phone_clean]
    if email_clean:
        filters.append(User.email == email_clean)

    if db.query(User).filter(or_(*filters)).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this phone number or email already exists.",
        )

    if db.query(Vehicle).filter(Vehicle.plate_number == plate_clean).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This vehicle plate number is already registered.",
        )

    vt = db.query(VehicleType).filter(VehicleType.id == vehicle_type_id).first()
    if not vt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected vehicle type not found.",
        )

    validate_license_for_vehicle(license_type, vt.code)

    issue_dt = parse_optional_date(license_issue_date, "Issue Date")
    expiry_dt = parse_optional_date(license_expiry_date, "Expiry Date")
    if issue_dt and expiry_dt and expiry_dt <= issue_dt:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="License expiry date must be after issue date.",
        )

    # Save public profile/vehicle photos and PRIVATE sensitive license/registration documents
    profile_url = await save_upload_file(profile_photo, "profile", private=False)
    lic_front_url = await save_upload_file(license_front_photo, "license_front", private=True)
    lic_back_url = await save_upload_file(license_back_photo, "license_back", private=True)
    reg_doc_url = await save_upload_file(vehicle_registration_doc, "vehicle_doc", private=True)
    veh_photo_url = await save_upload_file(vehicle_photo, "vehicle_photo", private=False)

    user = User(
        full_name=full_name.strip(),
        email=email_clean,
        phone=phone_clean,
        address=address.strip(),
        profile_photo_url=profile_url,
        password_hash=hash_password(password),
        role=UserRole.driver,
        is_active=True,
    )
    db.add(user)
    db.flush()

    driver = Driver(
        user_id=user.id,
        license_type=license_type.strip(),
        license_number=license_number.strip(),
        license_issue_date=issue_dt,
        license_expiry_date=expiry_dt,
        license_front_photo_url=lic_front_url,
        license_back_photo_url=lic_back_url,
        approval_status=ApprovalStatus.pending,
        is_online=False,
    )
    db.add(driver)
    db.flush()

    vehicle = Vehicle(
        driver_id=driver.id,
        vehicle_type_id=vehicle_type_id,
        plate_number=plate_clean,
        brand=(vehicle_brand or "").strip(),
        model=vehicle_model.strip(),
        color=(vehicle_color or "").strip(),
        registration_doc_url=reg_doc_url,
        vehicle_photo_url=veh_photo_url,
    )
    db.add(vehicle)

    location = DriverLocation(
        driver_id=driver.id,
        latitude=18.9429,
        longitude=96.4341,
    )
    db.add(location)

    db.commit()
    user = db.query(User).options(joinedload(User.driver_profile)).filter(User.id == user.id).first()

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return TokenResponse(access_token=token, user=build_user_response(user))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    ident = payload.identifier.strip()
    user = (
        db.query(User)
        .options(joinedload(User.driver_profile))
        .filter(or_(User.email == ident.lower(), User.phone == ident))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/phone or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is inactive. Please contact an administrator.",
        )

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return TokenResponse(access_token=token, user=build_user_response(user))


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return build_user_response(current_user)


@router.put("/profile", response_model=UserResponse)
async def update_profile(
    full_name: str = Form(..., min_length=2, max_length=120),
    phone: str = Form(..., min_length=6, max_length=30),
    email: Optional[str] = Form(default=None),
    address: Optional[str] = Form(default=None),
    profile_photo: Optional[UploadFile] = File(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    phone_clean = phone.strip()
    email_clean = email.lower().strip() if email and email.strip() else None

    conflict_filters = [User.phone == phone_clean]
    if email_clean:
        conflict_filters.append(User.email == email_clean)

    conflict = (
        db.query(User)
        .filter(User.id != current_user.id, or_(*conflict_filters))
        .first()
    )
    if conflict:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Another account already uses this phone number or email.",
        )

    user = (
        db.query(User)
        .options(joinedload(User.driver_profile))
        .filter(User.id == current_user.id)
        .first()
    )
    user.full_name = full_name.strip()
    user.phone = phone_clean
    user.email = email_clean
    user.address = address.strip() if address and address.strip() else None

    if profile_photo and profile_photo.filename:
        user.profile_photo_url = await save_upload_file(profile_photo, "profile", private=False)

    db.commit()
    db.refresh(user)
    return build_user_response(user)


@router.put("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == current_user.id).first()
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": "Password updated successfully."}
