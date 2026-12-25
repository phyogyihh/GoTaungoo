from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field

from app.models import ApprovalStatus


class VehicleTypeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    description: Optional[str] = None
    base_fare: Decimal
    per_km_rate: Decimal
    capacity: int


class VehicleUpsertRequest(BaseModel):
    vehicle_type_id: int
    plate_number: str = Field(..., min_length=3, max_length=40)
    brand: str = Field(..., min_length=2, max_length=80)
    model: str = Field(..., min_length=1, max_length=80)
    color: str = Field(..., min_length=2, max_length=50)
    year: Optional[int] = Field(default=None, ge=1980, le=2030)
    license_number: Optional[str] = Field(default=None, max_length=80)


class VehicleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    driver_id: int
    vehicle_type_id: int
    plate_number: str
    brand: Optional[str] = ""
    model: str
    color: Optional[str] = ""
    year: Optional[int] = None
    registration_doc_url: Optional[str] = None
    vehicle_photo_url: Optional[str] = None
    vehicle_type: Optional[VehicleTypeResponse] = None


class LocationUpdateRequest(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    heading: Optional[float] = Field(default=None, ge=0, le=360)


class LocationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    latitude: float
    longitude: float
    heading: Optional[float] = None
    updated_at: datetime


class DriverOnlineStatusRequest(BaseModel):
    is_online: bool


class DriverProfileResponse(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: Optional[str] = None
    phone: str
    address: Optional[str] = None
    profile_photo_url: Optional[str] = None
    is_active: bool
    license_type: Optional[str] = None
    license_number: Optional[str] = None
    license_issue_date: Optional[date] = None
    license_expiry_date: Optional[date] = None
    license_front_photo_url: Optional[str] = None
    license_back_photo_url: Optional[str] = None
    approval_status: ApprovalStatus
    is_online: bool
    rating_avg: float
    total_trips: int
    approved_at: Optional[datetime] = None
    created_at: datetime
    vehicle: Optional[VehicleResponse] = None
    location: Optional[LocationResponse] = None
    has_active_booking: bool = False


class AvailableDriverResponse(BaseModel):
    driver_id: int
    user_id: int
    full_name: str
    phone: str
    profile_photo_url: Optional[str] = None
    rating_avg: float
    total_trips: int
    is_online: bool
    vehicle: VehicleResponse
    location: LocationResponse
    distance_km: Optional[float] = None
    estimated_arrival_min: Optional[int] = None
