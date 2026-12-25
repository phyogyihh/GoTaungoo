from typing import List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models import Booking, BookingStatus, Driver, SafetyAlert, User, UserRole, Vehicle
from app.schemas.booking import (
    BookingCancelRequest,
    BookingResponse,
    ManualBookingCreateRequest,
    PublicTrackResponse,
    ReviewCreateRequest,
    SmartBookingCreateRequest,
)
from app.services.booking_service import (
    build_booking_response,
    cancel_booking_by_customer,
    confirm_trip_status_by_customer,
    create_manual_booking,
    create_smart_booking,
    load_booking_full,
    submit_booking_review,
)
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/bookings", tags=["Bookings"])


@router.post("/manual", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
async def create_manual(
    payload: ManualBookingCreateRequest,
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    booking, driver_user_ids = create_manual_booking(
        db=db,
        customer=current_user,
        vehicle_type_id=payload.vehicle_type_id,
        driver_id=payload.driver_id,
        pickup_address=payload.pickup_address,
        pickup_lat=payload.pickup_lat,
        pickup_lng=payload.pickup_lng,
        destination_address=payload.destination_address,
        destination_lat=payload.destination_lat,
        destination_lng=payload.destination_lng,
        payment_method=payload.payment_method,
        notes=payload.notes,
        scheduled_at=payload.scheduled_at,
        passenger_count=payload.passenger_count,
        require_customer_confirmation=payload.require_customer_confirmation,
    )
    await ws_manager.send_to_users(
        driver_user_ids,
        "new_booking_request",
        {
            "booking_id": booking.id,
            "booking_mode": booking.booking_mode.value,
            "pickup_address": booking.pickup_address,
            "destination_address": booking.destination_address,
            "estimated_fare": float(booking.estimated_fare),
            "customer_name": current_user.full_name,
        },
    )
    return build_booking_response(booking)


@router.post("/smart", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
async def create_smart(
    payload: SmartBookingCreateRequest,
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    booking, driver_user_ids = create_smart_booking(
        db=db,
        customer=current_user,
        vehicle_type_id=payload.vehicle_type_id,
        pickup_address=payload.pickup_address,
        pickup_lat=payload.pickup_lat,
        pickup_lng=payload.pickup_lng,
        destination_address=payload.destination_address,
        destination_lat=payload.destination_lat,
        destination_lng=payload.destination_lng,
        payment_method=payload.payment_method,
        notes=payload.notes,
        scheduled_at=payload.scheduled_at,
        passenger_count=payload.passenger_count,
        require_customer_confirmation=payload.require_customer_confirmation,
    )
    await ws_manager.send_to_users(
        driver_user_ids,
        "new_booking_request",
        {
            "booking_id": booking.id,
            "booking_mode": booking.booking_mode.value,
            "pickup_address": booking.pickup_address,
            "destination_address": booking.destination_address,
            "estimated_fare": float(booking.estimated_fare),
            "customer_name": current_user.full_name,
        },
    )
    return build_booking_response(booking)


@router.get("/my", response_model=List[BookingResponse])
def get_my_bookings(
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    bookings = (
        db.query(Booking)
        .options(
            joinedload(Booking.customer),
            joinedload(Booking.driver).joinedload(Driver.user),
            joinedload(Booking.driver).joinedload(Driver.location),
            joinedload(Booking.driver).joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Booking.vehicle_type),
            joinedload(Booking.payment),
            joinedload(Booking.review),
            joinedload(Booking.booking_requests),
        )
        .filter(Booking.customer_id == current_user.id)
        .order_by(Booking.created_at.desc())
        .all()
    )
    return [build_booking_response(b) for b in bookings]


@router.get("/track/{share_token}", response_model=PublicTrackResponse)
def track_booking_public(
    share_token: str,
    db: Session = Depends(get_db),
):
    """
    Public read-only live ride tracker for family & friends — no login required.
    Exposes only safe trip/driver tracking info (no private docs or customer email).
    """
    booking = (
        db.query(Booking)
        .options(
            joinedload(Booking.customer),
            joinedload(Booking.driver).joinedload(Driver.user),
            joinedload(Booking.driver).joinedload(Driver.location),
            joinedload(Booking.driver).joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Booking.vehicle_type),
            joinedload(Booking.booking_requests),
        )
        .filter(Booking.share_token == share_token.strip())
        .first()
    )
    if not booking:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Live trip tracking link not found or expired.",
        )

    full = build_booking_response(booking)
    active_alert = (
        db.query(SafetyAlert)
        .filter(SafetyAlert.booking_id == booking.id, SafetyAlert.status == "active")
        .order_by(SafetyAlert.created_at.desc())
        .first()
    )
    alert_dict = (
        {
            "id": active_alert.id,
            "alert_type": active_alert.alert_type,
            "severity": active_alert.severity,
            "latitude": active_alert.latitude,
            "longitude": active_alert.longitude,
            "g_force": active_alert.g_force,
            "message": active_alert.message,
            "created_at": active_alert.created_at.isoformat() if active_alert.created_at else None,
        }
        if active_alert
        else None
    )
    return PublicTrackResponse(
        booking_id=full.id,
        status=full.status,
        pending_confirmation_status=full.pending_confirmation_status,
        booking_mode=full.booking_mode,
        passenger_name=booking.customer.full_name if booking.customer else "GoTaungoo Rider",
        passenger_count=full.passenger_count,
        pickup_address=full.pickup_address,
        pickup_lat=full.pickup_lat,
        pickup_lng=full.pickup_lng,
        destination_address=full.destination_address,
        destination_lat=full.destination_lat,
        destination_lng=full.destination_lng,
        distance_km=full.distance_km,
        estimated_trip_min=full.estimated_trip_min,
        estimated_fare=full.final_fare or full.estimated_fare,
        scheduled_at=full.scheduled_at,
        created_at=full.created_at,
        vehicle_type=full.vehicle_type,
        driver=full.driver,
        driver_distance_to_pickup_km=full.driver_distance_to_pickup_km,
        driver_eta_min=full.driver_eta_min,
        active_safety_alert=alert_dict,
    )


@router.get("/{booking_id}", response_model=BookingResponse)
def get_booking_detail(
    booking_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = load_booking_full(db, booking_id)
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found.")

    if current_user.role == UserRole.customer and booking.customer_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == UserRole.driver:
        driver_id = current_user.driver_profile.id if current_user.driver_profile else None
        has_request = any(req.driver_id == driver_id for req in booking.booking_requests)
        if booking.driver_id != driver_id and not has_request:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    return build_booking_response(booking)


@router.post("/{booking_id}/cancel", response_model=BookingResponse)
async def cancel_booking(
    booking_id: int,
    payload: Optional[BookingCancelRequest] = Body(default=None),
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    booking, driver_user_ids = cancel_booking_by_customer(
        db,
        current_user.id,
        booking_id,
        reason=payload.reason if payload else None,
    )
    await ws_manager.send_to_users(
        driver_user_ids,
        "booking_cancelled",
        {
            "booking_id": booking.id,
            "cancelled_by": "customer",
            "reason": booking.cancellation_reason,
        },
    )
    return build_booking_response(booking)


@router.post("/{booking_id}/confirm-status", response_model=BookingResponse)
async def confirm_booking_status(
    booking_id: int,
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    booking, driver_user_id = confirm_trip_status_by_customer(db, current_user.id, booking_id)
    if driver_user_id:
        event_map = {
            BookingStatus.driver_arrived: "driver_arrived",
            BookingStatus.in_progress: "trip_started",
            BookingStatus.completed: "trip_completed",
        }
        await ws_manager.send_to_user(
            driver_user_id,
            event_map.get(booking.status, "booking_status_updated"),
            {
                "booking_id": booking.id,
                "status": booking.status.value,
                "confirmed_by": "customer",
                "message": f"Customer confirmed: {booking.status.value}",
            },
        )
    return build_booking_response(booking)


@router.post("/{booking_id}/review", response_model=BookingResponse, status_code=status.HTTP_201_CREATED)
def review_booking(
    booking_id: int,
    payload: ReviewCreateRequest,
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    booking = submit_booking_review(
        db=db,
        customer_id=current_user.id,
        booking_id=booking_id,
        rating=payload.rating,
        comment=payload.comment,
    )
    return build_booking_response(booking)
