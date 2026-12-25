from datetime import datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field

from app.models import (
    BookingMode,
    BookingRequestStatus,
    BookingStatus,
    PaymentMethod,
    PaymentStatus,
)
from app.schemas.driver import VehicleResponse, VehicleTypeResponse


class BaseBookingCreateRequest(BaseModel):
    vehicle_type_id: int
    pickup_address: str = Field(..., min_length=2, max_length=255)
    pickup_lat: float = Field(..., ge=-90, le=90)
    pickup_lng: float = Field(..., ge=-180, le=180)
    destination_address: str = Field(..., min_length=2, max_length=255)
    destination_lat: float = Field(..., ge=-90, le=90)
    destination_lng: float = Field(..., ge=-180, le=180)
    payment_method: PaymentMethod = Field(default=PaymentMethod.cash)
    passenger_count: int = Field(default=1, ge=1, le=10)
    scheduled_at: Optional[datetime] = None
    require_customer_confirmation: bool = True
    notes: Optional[str] = Field(default=None, max_length=500)


class ManualBookingCreateRequest(BaseBookingCreateRequest):
    driver_id: int


class SmartBookingCreateRequest(BaseBookingCreateRequest):
    pass


class BookingCancelRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=255)


class BookingStatusUpdateRequest(BaseModel):
    status: BookingStatus
    reason: Optional[str] = Field(default=None, max_length=255)


class ReviewCreateRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=500)


class PaymentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Decimal
    payment_method: PaymentMethod
    status: PaymentStatus
    paid_at: Optional[datetime] = None


class ReviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    rating: int
    comment: Optional[str] = None
    created_at: datetime


class SimplePerson(BaseModel):
    id: int
    full_name: str
    phone: str
    email: Optional[str] = None


class BookingDriverSummary(BaseModel):
    driver_id: int
    full_name: str
    phone: str
    profile_photo_url: Optional[str] = None
    rating_avg: float
    total_trips: int
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    vehicle: Optional[VehicleResponse] = None


class BookingResponse(BaseModel):
    id: int
    customer_id: int
    driver_id: Optional[int] = None
    vehicle_type_id: int
    booking_mode: BookingMode
    pickup_address: str
    pickup_lat: float
    pickup_lng: float
    destination_address: str
    destination_lat: float
    destination_lng: float
    distance_km: float
    passenger_count: int = 1
    estimated_trip_min: Optional[int] = None
    driver_distance_to_pickup_km: Optional[float] = None
    driver_eta_min: Optional[int] = None
    active_safety_alert: Optional[dict] = None
    estimated_fare: Decimal
    final_fare: Optional[Decimal] = None
    status: BookingStatus
    pending_confirmation_status: Optional[str] = None
    require_customer_confirmation: bool = True
    notes: Optional[str] = None
    share_token: Optional[str] = None
    scheduled_at: Optional[datetime] = None
    cancellation_reason: Optional[str] = None
    cancelled_by: Optional[str] = None
    created_at: datetime
    accepted_at: Optional[datetime] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    customer: Optional[SimplePerson] = None
    driver: Optional[BookingDriverSummary] = None
    vehicle_type: Optional[VehicleTypeResponse] = None
    payment: Optional[PaymentResponse] = None
    review: Optional[ReviewResponse] = None
    pending_requests_count: int = 0


class PublicTrackResponse(BaseModel):
    booking_id: int
    status: BookingStatus
    pending_confirmation_status: Optional[str] = None
    booking_mode: BookingMode
    passenger_name: str
    passenger_count: int = 1
    pickup_address: str
    pickup_lat: float
    pickup_lng: float
    destination_address: str
    destination_lat: float
    destination_lng: float
    distance_km: float
    estimated_trip_min: Optional[int] = None
    estimated_fare: Decimal
    scheduled_at: Optional[datetime] = None
    created_at: datetime
    vehicle_type: Optional[VehicleTypeResponse] = None
    driver: Optional[BookingDriverSummary] = None
    driver_distance_to_pickup_km: Optional[float] = None
    driver_eta_min: Optional[int] = None
    active_safety_alert: Optional[dict] = None


class BookingRequestItemResponse(BaseModel):
    id: int
    booking_id: int
    driver_id: int
    status: BookingRequestStatus
    distance_to_pickup_km: Optional[float] = None
    eta_to_pickup_min: Optional[int] = None
    priority_rank: int
    created_at: datetime
    responded_at: Optional[datetime] = None
    booking: BookingResponse
