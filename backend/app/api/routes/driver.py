from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_driver
from app.core.database import get_db
from app.models import (
    ApprovalStatus,
    Booking,
    BookingRequest,
    BookingRequestStatus,
    BookingStatus,
    Driver,
    DriverLocation,
    Vehicle,
    VehicleType,
)
from app.schemas.booking import (
    BookingRequestItemResponse,
    BookingResponse,
    BookingStatusUpdateRequest,
)
from app.schemas.driver import (
    DriverOnlineStatusRequest,
    DriverProfileResponse,
    LocationResponse,
    LocationUpdateRequest,
    VehicleResponse,
    VehicleUpsertRequest,
)
from app.services.booking_service import (
    accept_booking_request_transactionally,
    build_booking_response,
    build_driver_profile_response,
    build_vehicle_response,
    driver_has_active_booking,
    estimate_travel_minutes,
    haversine_km,
    reject_booking_request,
    update_trip_status,
    validate_license_for_vehicle,
)
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/driver", tags=["Driver"])


@router.get("/profile", response_model=DriverProfileResponse)
def get_driver_profile(
    driver: Driver = Depends(get_current_driver),
    db: Session = Depends(get_db),
):
    driver = (
        db.query(Driver)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Driver.location),
        )
        .filter(Driver.id == driver.id)
        .first()
    )
    has_active = driver_has_active_booking(db, driver.id)
    return build_driver_profile_response(driver, has_active=has_active)


@router.put("/vehicle", response_model=VehicleResponse)
def upsert_vehicle(
    payload: VehicleUpsertRequest,
    driver: Driver = Depends(get_current_driver),
    db: Session = Depends(get_db),
):
    vt = db.query(VehicleType).filter(VehicleType.id == payload.vehicle_type_id).first()
    if not vt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle type not found.")

    validate_license_for_vehicle(driver.license_type, vt.code)

    plate = payload.plate_number.strip().upper()
    existing_plate = (
        db.query(Vehicle)
        .filter(Vehicle.plate_number == plate, Vehicle.driver_id != driver.id)
        .first()
    )
    if existing_plate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This vehicle plate number is already registered to another driver.",
        )

    if payload.license_number:
        driver.license_number = payload.license_number.strip()

    vehicle = db.query(Vehicle).filter(Vehicle.driver_id == driver.id).first()
    if vehicle:
        vehicle.vehicle_type_id = payload.vehicle_type_id
        vehicle.plate_number = plate
        vehicle.brand = payload.brand.strip()
        vehicle.model = payload.model.strip()
        vehicle.color = payload.color.strip()
        vehicle.year = payload.year
    else:
        vehicle = Vehicle(
            driver_id=driver.id,
            vehicle_type_id=payload.vehicle_type_id,
            plate_number=plate,
            brand=payload.brand.strip(),
            model=payload.model.strip(),
            color=payload.color.strip(),
            year=payload.year,
        )
        db.add(vehicle)

    db.commit()
    vehicle = (
        db.query(Vehicle)
        .options(joinedload(Vehicle.vehicle_type))
        .filter(Vehicle.driver_id == driver.id)
        .first()
    )
    return build_vehicle_response(vehicle)


@router.put("/location", response_model=LocationResponse)
async def update_location(
    payload: LocationUpdateRequest,
    driver: Driver = Depends(get_current_driver),
    db: Session = Depends(get_db),
):
    loc = db.query(DriverLocation).filter(DriverLocation.driver_id == driver.id).first()
    if loc:
        loc.latitude = payload.latitude
        loc.longitude = payload.longitude
        loc.heading = payload.heading
    else:
        loc = DriverLocation(
            driver_id=driver.id,
            latitude=payload.latitude,
            longitude=payload.longitude,
            heading=payload.heading,
        )
        db.add(loc)
    db.commit()
    db.refresh(loc)

    # Notify customer of active trip in real time when driver moves
    active_booking = (
        db.query(Booking)
        .filter(
            Booking.driver_id == driver.id,
            Booking.status.in_(
                (BookingStatus.accepted, BookingStatus.driver_arrived, BookingStatus.in_progress)
            ),
        )
        .first()
    )
    if active_booking:
        await ws_manager.send_to_user(
            active_booking.customer_id,
            "driver_location_updated",
            {
                "booking_id": active_booking.id,
                "latitude": loc.latitude,
                "longitude": loc.longitude,
            },
        )

    return LocationResponse.model_validate(loc)


@router.patch("/status", response_model=DriverProfileResponse)
def toggle_online_status(
    payload: DriverOnlineStatusRequest,
    driver: Driver = Depends(get_current_driver),
    db: Session = Depends(get_db),
):
    if payload.is_online:
        if driver.approval_status != ApprovalStatus.approved:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your driver account must be approved by Admin before going online.",
            )
        if not driver.vehicle:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please add your vehicle information before going online.",
            )

    driver.is_online = payload.is_online
    db.commit()

    driver = (
        db.query(Driver)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Driver.location),
        )
        .filter(Driver.id == driver.id)
        .first()
    )
    return build_driver_profile_response(driver, has_active=driver_has_active_booking(db, driver.id))


@router.get("/requests", response_model=List[BookingRequestItemResponse])
def get_incoming_requests(
    driver: Driver = Depends(get_current_driver),
    db: Session = Depends(get_db),
):
    reqs = (
        db.query(BookingRequest)
        .join(Booking, BookingRequest.booking_id == Booking.id)
        .options(
            joinedload(BookingRequest.booking).joinedload(Booking.customer),
            joinedload(BookingRequest.booking).joinedload(Booking.vehicle_type),
            joinedload(BookingRequest.booking).joinedload(Booking.payment),
            joinedload(BookingRequest.booking).joinedload(Booking.booking_requests),
        )
        .filter(
            BookingRequest.driver_id == driver.id,
            BookingRequest.status == BookingRequestStatus.pending,
            Booking.status == BookingStatus.pending,
        )
        .order_by(BookingRequest.created_at.desc())
        .all()
    )
    result = []
    for r in reqs:
        vt_code = r.booking.vehicle_type.code if r.booking.vehicle_type else None
        dist_km = r.distance_to_pickup_km
        if dist_km is None and driver.location:
            dist_km = haversine_km(
                driver.location.latitude,
                driver.location.longitude,
                r.booking.pickup_lat,
                r.booking.pickup_lng,
            )
        result.append(
            BookingRequestItemResponse(
                id=r.id,
                booking_id=r.booking_id,
                driver_id=r.driver_id,
                status=r.status,
                distance_to_pickup_km=dist_km,
                eta_to_pickup_min=estimate_travel_minutes(dist_km, vt_code),
                priority_rank=r.priority_rank,
                created_at=r.created_at,
                responded_at=r.responded_at,
                booking=build_booking_response(r.booking),
            )
        )
    return result


@router.post("/requests/{request_id}/accept", response_model=BookingResponse)
async def accept_request(
    request_id: int,
    driver: Driver = Depends(get_current_driver),
    db: Session = Depends(get_db),
):
    booking = accept_booking_request_transactionally(db, driver.id, request_id)
    booking_resp = build_booking_response(booking)
    await ws_manager.send_to_user(
        booking.customer_id,
        "booking_accepted",
        {
            "booking_id": booking.id,
            "driver_name": driver.user.full_name,
            "driver_phone": driver.user.phone,
            "plate_number": driver.vehicle.plate_number if driver.vehicle else "",
            "distance_to_pickup_km": booking_resp.driver_distance_to_pickup_km,
            "eta_min": booking_resp.driver_eta_min,
        },
    )
    return booking_resp


@router.post("/requests/{request_id}/reject")
async def reject_request(
    request_id: int,
    driver: Driver = Depends(get_current_driver),
    db: Session = Depends(get_db),
):
    req, booking, reassigned_user_ids, was_cancelled = reject_booking_request(db, driver.id, request_id)

    if reassigned_user_ids:
        await ws_manager.send_to_users(
            reassigned_user_ids,
            "new_booking_request",
            {
                "booking_id": booking.id,
                "booking_mode": booking.booking_mode.value,
                "pickup_address": booking.pickup_address,
                "destination_address": booking.destination_address,
                "estimated_fare": float(booking.estimated_fare),
                "customer_name": booking.customer.full_name if booking.customer else "",
            },
        )
        await ws_manager.send_to_user(
            booking.customer_id,
            "booking_reassigned",
            {
                "booking_id": booking.id,
                "reassigned_count": len(reassigned_user_ids),
            },
        )
    elif was_cancelled:
        await ws_manager.send_to_user(
            booking.customer_id,
            "booking_cancelled",
            {
                "booking_id": booking.id,
                "cancelled_by": booking.cancelled_by or "system",
                "reason": booking.cancellation_reason,
            },
        )

    return {
        "id": req.id,
        "status": req.status.value,
        "reassigned_count": len(reassigned_user_ids),
        "booking_cancelled": was_cancelled,
        "message": (
            "Booking request rejected and reassigned to next nearby driver."
            if reassigned_user_ids
            else "Booking request rejected."
        ),
    }


@router.patch("/trips/{booking_id}/status", response_model=BookingResponse)
async def change_trip_status(
    booking_id: int,
    payload: BookingStatusUpdateRequest,
    driver: Driver = Depends(get_current_driver),
    db: Session = Depends(get_db),
):
    booking = update_trip_status(db, driver.id, booking_id, payload.status, reason=payload.reason)

    if payload.status == BookingStatus.cancelled:
        await ws_manager.send_to_user(
            booking.customer_id,
            "booking_cancelled",
            {
                "booking_id": booking.id,
                "status": booking.status.value,
                "driver_name": driver.user.full_name,
                "reason": booking.cancellation_reason,
            },
        )
    elif booking.pending_confirmation_status:
        await ws_manager.send_to_user(
            booking.customer_id,
            "status_confirmation_requested",
            {
                "booking_id": booking.id,
                "status": booking.status.value,
                "requested_status": payload.status.value,
                "driver_name": driver.user.full_name,
                "message": f"Driver {driver.user.full_name} marked '{payload.status.value}'. Please confirm.",
            },
        )
    else:
        event_map = {
            BookingStatus.driver_arrived: "driver_arrived",
            BookingStatus.in_progress: "trip_started",
            BookingStatus.completed: "trip_completed",
        }
        event_type = event_map.get(booking.status)
        if event_type:
            await ws_manager.send_to_user(
                booking.customer_id,
                event_type,
                {
                    "booking_id": booking.id,
                    "status": booking.status.value,
                    "driver_name": driver.user.full_name,
                    "final_fare": float(booking.final_fare or booking.estimated_fare),
                },
            )

    return build_booking_response(booking)


@router.get("/trips", response_model=List[BookingResponse])
def get_driver_trips(
    driver: Driver = Depends(get_current_driver),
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
        .filter(Booking.driver_id == driver.id)
        .order_by(Booking.created_at.desc())
        .all()
    )
    return [build_booking_response(b) for b in bookings]
