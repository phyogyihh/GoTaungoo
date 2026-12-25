from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import math
import secrets
from typing import Iterable, List, Optional, Set, Tuple

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models import (
    ApprovalStatus,
    Booking,
    BookingMode,
    BookingRequest,
    BookingRequestStatus,
    BookingStatus,
    Driver,
    DriverLocation,
    Payment,
    PaymentMethod,
    PaymentStatus,
    Review,
    User,
    Vehicle,
    VehicleType,
)
from app.schemas.booking import (
    BookingDriverSummary,
    BookingResponse,
    PaymentResponse,
    ReviewResponse,
    SimplePerson,
)
from app.schemas.driver import (
    AvailableDriverResponse,
    DriverProfileResponse,
    LocationResponse,
    VehicleResponse,
    VehicleTypeResponse,
)

ACTIVE_BOOKING_STATUSES = (
    BookingStatus.accepted,
    BookingStatus.driver_arrived,
    BookingStatus.in_progress,
)

CUSTOMER_OPEN_BOOKING_STATUSES = (
    BookingStatus.pending,
    BookingStatus.accepted,
    BookingStatus.driver_arrived,
    BookingStatus.in_progress,
)

LICENSE_ALLOWED_VEHICLES = {
    "A": {"motorcycle"},
    "C": {"three_wheeler", "motorcycle"},
    "B": {"taxi", "three_wheeler", "motorcycle"},
    "D": {"taxi", "three_wheeler", "motorcycle"},
    "E": {"taxi", "three_wheeler", "motorcycle"},
}


def validate_license_for_vehicle(license_type: Optional[str], vehicle_type_code: str) -> None:
    """
    Ensures the driver's license class is equal to or higher than the chosen vehicle type.
    - A (Motorcycle) -> motorcycle only
    - C (Three-Wheeler) -> three_wheeler, motorcycle
    - B / D / E -> taxi, three_wheeler, motorcycle
    """
    if not license_type:
        return
    code_letter = license_type.strip().upper()[:1]
    allowed = LICENSE_ALLOWED_VEHICLES.get(code_letter)
    if allowed is not None and vehicle_type_code not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Driving license '{license_type}' is not valid for vehicle type '{vehicle_type_code}'. "
                f"Allowed vehicle types for license {code_letter}: {', '.join(sorted(allowed))}."
            ),
        )


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


VEHICLE_AVG_SPEED_KMH = {
    "motorcycle": 30.0,
    "taxi": 28.0,
    "three_wheeler": 22.0,
}


def estimate_travel_minutes(distance_km: Optional[float], vehicle_code: Optional[str] = None) -> Optional[int]:
    if distance_km is None:
        return None
    speed = VEHICLE_AVG_SPEED_KMH.get((vehicle_code or "").lower(), 26.0)
    return max(2, int(round((float(distance_km) / speed) * 60.0)))


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(r * c, 2)


def calculate_fare(vehicle_type: VehicleType, distance_km: float) -> Decimal:
    raw = Decimal(vehicle_type.base_fare) + Decimal(str(distance_km)) * Decimal(vehicle_type.per_km_rate)
    rounded = (raw / Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP) * Decimal("100")
    return max(Decimal(vehicle_type.base_fare), rounded).quantize(Decimal("0.01"))


def _active_now_filter():
    """
    A booking occupies the driver right now if:
    - status is driver_arrived or in_progress, OR
    - status is accepted AND (scheduled_at IS NULL OR scheduled_at <= now + 15 min)
    Future scheduled bookings (> 15 min away) stay in the driver's Scheduled Queue.
    """
    due_cutoff = utcnow() + timedelta(minutes=15)
    return (
        Booking.status.in_((BookingStatus.driver_arrived, BookingStatus.in_progress))
        | (
            (Booking.status == BookingStatus.accepted)
            & ((Booking.scheduled_at.is_(None)) | (Booking.scheduled_at <= due_cutoff))
        )
    )


def driver_has_active_booking(db: Session, driver_id: int) -> bool:
    return (
        db.query(Booking.id)
        .filter(
            Booking.driver_id == driver_id,
            _active_now_filter(),
        )
        .first()
        is not None
    )


def customer_has_conflicting_booking(
    db: Session,
    customer_id: int,
    scheduled_at: Optional[datetime] = None,
) -> Optional[str]:
    """
    Checks whether the customer already has a conflicting open booking:
    - Immediate ('Now') booking (`scheduled_at is None`):
      Allowed even if the customer has future scheduled bookings on other days.
      Blocked only if the customer already has an open immediate booking (or active ride right now).
    - Scheduled booking (`scheduled_at is not None`):
      Blocked if the customer already has an open scheduled booking on the SAME calendar date.
    """
    open_bookings = (
        db.query(Booking)
        .filter(
            Booking.customer_id == customer_id,
            Booking.status.in_(CUSTOMER_OPEN_BOOKING_STATUSES),
        )
        .all()
    )
    if not open_bookings:
        return None

    due_cutoff = utcnow() + timedelta(minutes=15)

    if scheduled_at is None:
        for b in open_bookings:
            if b.scheduled_at is None:
                return "You already have an active immediate booking. Please complete or cancel it first."
            sched = b.scheduled_at if b.scheduled_at.tzinfo else b.scheduled_at.replace(tzinfo=timezone.utc)
            if b.status in (BookingStatus.driver_arrived, BookingStatus.in_progress) or sched <= due_cutoff:
                return "You already have a ride in progress right now."
        return None

    target_date = scheduled_at.astimezone(timezone.utc).date()
    for b in open_bookings:
        if b.scheduled_at is not None:
            b_sched = b.scheduled_at if b.scheduled_at.tzinfo else b.scheduled_at.replace(tzinfo=timezone.utc)
            if b_sched.astimezone(timezone.utc).date() == target_date:
                return (
                    f"You already have a scheduled booking on {target_date.isoformat()}. "
                    "You cannot book two scheduled trips on the same day."
                )
    return None


def get_busy_driver_ids(db: Session) -> Set[int]:
    rows = (
        db.query(Booking.driver_id)
        .filter(
            Booking.driver_id.isnot(None),
            _active_now_filter(),
        )
        .distinct()
        .all()
    )
    return {row[0] for row in rows if row[0] is not None}


def build_vehicle_response(vehicle: Optional[Vehicle]) -> Optional[VehicleResponse]:
    if not vehicle:
        return None
    return VehicleResponse(
        id=vehicle.id,
        driver_id=vehicle.driver_id,
        vehicle_type_id=vehicle.vehicle_type_id,
        plate_number=vehicle.plate_number,
        brand=vehicle.brand or "",
        model=vehicle.model,
        color=vehicle.color or "",
        year=vehicle.year,
        registration_doc_url=vehicle.registration_doc_url,
        vehicle_photo_url=vehicle.vehicle_photo_url,
        vehicle_type=VehicleTypeResponse.model_validate(vehicle.vehicle_type)
        if vehicle.vehicle_type
        else None,
    )


def build_driver_profile_response(driver: Driver, has_active: bool = False) -> DriverProfileResponse:
    return DriverProfileResponse(
        id=driver.id,
        user_id=driver.user_id,
        full_name=driver.user.full_name,
        email=driver.user.email,
        phone=driver.user.phone,
        address=driver.user.address,
        profile_photo_url=driver.user.profile_photo_url,
        is_active=driver.user.is_active,
        license_type=driver.license_type,
        license_number=driver.license_number,
        license_issue_date=driver.license_issue_date,
        license_expiry_date=driver.license_expiry_date,
        license_front_photo_url=driver.license_front_photo_url,
        license_back_photo_url=driver.license_back_photo_url,
        approval_status=driver.approval_status,
        is_online=driver.is_online,
        rating_avg=round(driver.rating_avg or 5.0, 2),
        total_trips=driver.total_trips,
        approved_at=driver.approved_at,
        created_at=driver.created_at,
        vehicle=build_vehicle_response(driver.vehicle),
        location=LocationResponse.model_validate(driver.location) if driver.location else None,
        has_active_booking=has_active,
    )


def build_booking_response(booking: Booking) -> BookingResponse:
    customer_info = (
        SimplePerson(
            id=booking.customer.id,
            full_name=booking.customer.full_name,
            phone=booking.customer.phone,
            email=booking.customer.email,
        )
        if booking.customer
        else None
    )

    driver_info = None
    if booking.driver and booking.driver.user:
        driver_info = BookingDriverSummary(
            driver_id=booking.driver.id,
            full_name=booking.driver.user.full_name,
            phone=booking.driver.user.phone,
            profile_photo_url=booking.driver.user.profile_photo_url,
            rating_avg=round(booking.driver.rating_avg or 5.0, 2),
            total_trips=booking.driver.total_trips,
            latitude=booking.driver.location.latitude if booking.driver.location else None,
            longitude=booking.driver.location.longitude if booking.driver.location else None,
            vehicle=build_vehicle_response(booking.driver.vehicle),
        )

    pending_count = sum(
        1 for req in (booking.booking_requests or []) if req.status == BookingRequestStatus.pending
    )

    vt_code = booking.vehicle_type.code if booking.vehicle_type else None
    est_trip_min = estimate_travel_minutes(booking.distance_km, vt_code)

    drv_dist_km = None
    drv_eta_min = None
    if booking.driver and booking.driver.location:
        drv_dist_km = haversine_km(
            booking.driver.location.latitude,
            booking.driver.location.longitude,
            booking.pickup_lat,
            booking.pickup_lng,
        )
        drv_eta_min = estimate_travel_minutes(drv_dist_km, vt_code)

    return BookingResponse(
        id=booking.id,
        customer_id=booking.customer_id,
        driver_id=booking.driver_id,
        vehicle_type_id=booking.vehicle_type_id,
        booking_mode=booking.booking_mode,
        pickup_address=booking.pickup_address,
        pickup_lat=booking.pickup_lat,
        pickup_lng=booking.pickup_lng,
        destination_address=booking.destination_address,
        destination_lat=booking.destination_lat,
        destination_lng=booking.destination_lng,
        distance_km=booking.distance_km,
        passenger_count=booking.passenger_count or 1,
        estimated_trip_min=est_trip_min,
        driver_distance_to_pickup_km=drv_dist_km,
        driver_eta_min=drv_eta_min,
        estimated_fare=booking.estimated_fare,
        final_fare=booking.final_fare,
        status=booking.status,
        pending_confirmation_status=booking.pending_confirmation_status,
        require_customer_confirmation=bool(booking.require_customer_confirmation),
        notes=booking.notes,
        share_token=booking.share_token,
        scheduled_at=booking.scheduled_at,
        cancellation_reason=booking.cancellation_reason,
        cancelled_by=booking.cancelled_by,
        created_at=booking.created_at,
        accepted_at=booking.accepted_at,
        started_at=booking.started_at,
        completed_at=booking.completed_at,
        cancelled_at=booking.cancelled_at,
        customer=customer_info,
        driver=driver_info,
        vehicle_type=VehicleTypeResponse.model_validate(booking.vehicle_type)
        if booking.vehicle_type
        else None,
        payment=PaymentResponse.model_validate(booking.payment) if booking.payment else None,
        review=ReviewResponse.model_validate(booking.review) if booking.review else None,
        pending_requests_count=pending_count,
    )


def load_booking_full(db: Session, booking_id: int) -> Optional[Booking]:
    return (
        db.query(Booking)
        .options(
            joinedload(Booking.customer),
            joinedload(Booking.driver).joinedload(Driver.user),
            joinedload(Booking.driver).joinedload(Driver.location),
            joinedload(Booking.driver).joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Booking.vehicle_type),
            joinedload(Booking.payment),
            joinedload(Booking.review),
            joinedload(Booking.booking_requests).joinedload(BookingRequest.driver),
        )
        .filter(Booking.id == booking_id)
        .first()
    )


def _smart_match_score(driver: Driver, distance_km: Optional[float]) -> float:
    """
    Lower score is better:
    - Primary factor: distance_km to pickup
    - Quality bonus: higher rating reduces effective distance up to 0.4 km
    - Reliability bonus: completed trips reduce effective distance up to 0.3 km
    """
    dist = distance_km if distance_km is not None else 9999.0
    rating_bonus = ((driver.rating_avg or 5.0) - 4.0) * 0.4
    experience_bonus = min(driver.total_trips or 0, 100) * 0.003
    return dist - rating_bonus - experience_bonus


def find_available_drivers(
    db: Session,
    vehicle_type_id: Optional[int] = None,
    pickup_lat: Optional[float] = None,
    pickup_lng: Optional[float] = None,
    exclude_driver_ids: Optional[Iterable[int]] = None,
    max_radius_km: float = 25.0,
) -> List[Tuple[Driver, Optional[float]]]:
    busy_ids = get_busy_driver_ids(db)
    excluded = set(exclude_driver_ids or []) | busy_ids

    query = (
        db.query(Driver)
        .join(User, Driver.user_id == User.id)
        .join(Vehicle, Vehicle.driver_id == Driver.id)
        .join(DriverLocation, DriverLocation.driver_id == Driver.id)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Driver.location),
        )
        .filter(
            Driver.approval_status == ApprovalStatus.approved,
            Driver.is_online.is_(True),
            User.is_active.is_(True),
        )
    )

    if vehicle_type_id is not None:
        query = query.filter(Vehicle.vehicle_type_id == vehicle_type_id)

    drivers = [d for d in query.all() if d.id not in excluded]

    results: List[Tuple[Driver, Optional[float]]] = []
    for d in drivers:
        dist = None
        if pickup_lat is not None and pickup_lng is not None and d.location:
            dist = haversine_km(pickup_lat, pickup_lng, d.location.latitude, d.location.longitude)
        results.append((d, dist))

    if pickup_lat is not None and pickup_lng is not None:
        within_radius = [item for item in results if item[1] is not None and item[1] <= max_radius_km]
        pool = within_radius if within_radius else results
        pool.sort(key=lambda item: (_smart_match_score(item[0], item[1]), -(item[0].rating_avg or 5.0)))
        return pool

    results.sort(key=lambda item: (-(item[0].rating_avg or 5.0), -item[0].total_trips))
    return results


def list_available_driver_responses(
    db: Session,
    vehicle_type_id: Optional[int] = None,
    pickup_lat: Optional[float] = None,
    pickup_lng: Optional[float] = None,
) -> List[AvailableDriverResponse]:
    matched = find_available_drivers(db, vehicle_type_id, pickup_lat, pickup_lng)
    output: List[AvailableDriverResponse] = []
    for driver, dist in matched:
        eta = max(2, int(round((dist / 25.0) * 60))) if dist is not None else None
        output.append(
            AvailableDriverResponse(
                driver_id=driver.id,
                user_id=driver.user_id,
                full_name=driver.user.full_name,
                phone=driver.user.phone,
                profile_photo_url=driver.user.profile_photo_url,
                rating_avg=round(driver.rating_avg or 5.0, 2),
                total_trips=driver.total_trips,
                is_online=driver.is_online,
                vehicle=build_vehicle_response(driver.vehicle),
                location=LocationResponse.model_validate(driver.location),
                distance_km=dist,
                estimated_arrival_min=eta,
            )
        )
    return output


def _validate_pickup_and_destination(
    pickup_address: str,
    pickup_lat: float,
    pickup_lng: float,
    destination_address: str,
    destination_lat: float,
    destination_lng: float,
) -> None:
    same_address = pickup_address.strip().lower() == destination_address.strip().lower()
    raw_dist = haversine_km(pickup_lat, pickup_lng, destination_lat, destination_lng)
    if same_address or raw_dist < 0.05:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pickup location and destination cannot be the same.",
        )


def _normalize_scheduled_at(scheduled_at: Optional[datetime]) -> Optional[datetime]:
    if scheduled_at is None:
        return None
    dt = scheduled_at if scheduled_at.tzinfo else scheduled_at.replace(tzinfo=timezone.utc)
    if dt < utcnow() - timedelta(minutes=2):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Scheduled booking date & time cannot be in the past.",
        )
    return dt


def create_manual_booking(
    db: Session,
    customer: User,
    vehicle_type_id: int,
    driver_id: int,
    pickup_address: str,
    pickup_lat: float,
    pickup_lng: float,
    destination_address: str,
    destination_lat: float,
    destination_lng: float,
    payment_method: PaymentMethod,
    notes: Optional[str],
    scheduled_at: Optional[datetime] = None,
    passenger_count: int = 1,
    require_customer_confirmation: bool = True,
) -> Tuple[Booking, List[int]]:
    try:
        # Lock customer row to prevent duplicate simultaneous bookings by same customer
        db.query(User).filter(User.id == customer.id).with_for_update().first()
        sched_dt = _normalize_scheduled_at(scheduled_at)
        conflict_msg = customer_has_conflicting_booking(db, customer.id, sched_dt)
        if conflict_msg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=conflict_msg,
            )
        _validate_pickup_and_destination(
            pickup_address,
            pickup_lat,
            pickup_lng,
            destination_address,
            destination_lat,
            destination_lng,
        )

        vehicle_type = db.query(VehicleType).filter(VehicleType.id == vehicle_type_id).first()
        if not vehicle_type:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle type not found.")
        if passenger_count < 1 or passenger_count > vehicle_type.capacity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{vehicle_type.name} supports a maximum of {vehicle_type.capacity} passenger(s).",
            )

        # Lock driver row so another customer cannot book a driver who is starting/on an active trip
        db.query(Driver).filter(Driver.id == driver_id).with_for_update().first()

        driver = (
            db.query(Driver)
            .options(joinedload(Driver.user), joinedload(Driver.vehicle), joinedload(Driver.location))
            .filter(Driver.id == driver_id)
            .first()
        )
        if not driver or not driver.user or not driver.user.is_active:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected driver not found.")
        if driver.approval_status != ApprovalStatus.approved:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected driver is not approved by Admin yet.",
            )
        if not driver.is_online:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected driver is currently offline.",
            )
        if not driver.vehicle or driver.vehicle.vehicle_type_id != vehicle_type_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected driver's vehicle does not match the chosen vehicle type.",
            )
        if driver_has_active_booking(db, driver.id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Selected driver is currently busy on another active trip.",
            )

        distance_km = max(0.5, haversine_km(pickup_lat, pickup_lng, destination_lat, destination_lng))
        estimated_fare = calculate_fare(vehicle_type, distance_km)

        booking = Booking(
            customer_id=customer.id,
            driver_id=None,
            vehicle_type_id=vehicle_type_id,
            booking_mode=BookingMode.manual,
            pickup_address=pickup_address.strip(),
            pickup_lat=pickup_lat,
            pickup_lng=pickup_lng,
            destination_address=destination_address.strip(),
            destination_lat=destination_lat,
            destination_lng=destination_lng,
            distance_km=distance_km,
            passenger_count=passenger_count,
            estimated_fare=estimated_fare,
            status=BookingStatus.pending,
            notes=notes.strip() if notes else None,
            share_token=secrets.token_urlsafe(12),
            scheduled_at=sched_dt,
            require_customer_confirmation=require_customer_confirmation,
        )
        db.add(booking)
        db.flush()

        dist_to_pickup = (
            haversine_km(pickup_lat, pickup_lng, driver.location.latitude, driver.location.longitude)
            if driver.location
            else None
        )
        db.add(
            BookingRequest(
                booking_id=booking.id,
                driver_id=driver.id,
                status=BookingRequestStatus.pending,
                distance_to_pickup_km=dist_to_pickup,
                priority_rank=1,
            )
        )
        db.add(
            Payment(
                booking_id=booking.id,
                amount=estimated_fare,
                payment_method=payment_method,
                status=PaymentStatus.pending,
            )
        )
        db.commit()
        return load_booking_full(db, booking.id), [driver.user_id]
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def create_smart_booking(
    db: Session,
    customer: User,
    vehicle_type_id: int,
    pickup_address: str,
    pickup_lat: float,
    pickup_lng: float,
    destination_address: str,
    destination_lat: float,
    destination_lng: float,
    payment_method: PaymentMethod,
    notes: Optional[str],
    scheduled_at: Optional[datetime] = None,
    passenger_count: int = 1,
    max_candidates: int = 3,
    require_customer_confirmation: bool = True,
) -> Tuple[Booking, List[int]]:
    """
    Dispatches to the top `max_candidates` nearest & highest-rated eligible drivers.
    If all of them reject, `reject_booking_request` automatically searches for the
    next batch of eligible drivers!
    """
    try:
        db.query(User).filter(User.id == customer.id).with_for_update().first()
        sched_dt = _normalize_scheduled_at(scheduled_at)
        conflict_msg = customer_has_conflicting_booking(db, customer.id, sched_dt)
        if conflict_msg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=conflict_msg,
            )
        _validate_pickup_and_destination(
            pickup_address,
            pickup_lat,
            pickup_lng,
            destination_address,
            destination_lat,
            destination_lng,
        )

        vehicle_type = db.query(VehicleType).filter(VehicleType.id == vehicle_type_id).first()
        if not vehicle_type:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle type not found.")
        if passenger_count < 1 or passenger_count > vehicle_type.capacity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{vehicle_type.name} supports a maximum of {vehicle_type.capacity} passenger(s).",
            )

        candidates = find_available_drivers(
            db,
            vehicle_type_id=vehicle_type_id,
            pickup_lat=pickup_lat,
            pickup_lng=pickup_lng,
        )
        if not candidates:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No approved online drivers are currently available for this vehicle type.",
            )

        distance_km = max(0.5, haversine_km(pickup_lat, pickup_lng, destination_lat, destination_lng))
        estimated_fare = calculate_fare(vehicle_type, distance_km)

        booking = Booking(
            customer_id=customer.id,
            driver_id=None,
            vehicle_type_id=vehicle_type_id,
            booking_mode=BookingMode.smart,
            pickup_address=pickup_address.strip(),
            pickup_lat=pickup_lat,
            pickup_lng=pickup_lng,
            destination_address=destination_address.strip(),
            destination_lat=destination_lat,
            destination_lng=destination_lng,
            distance_km=distance_km,
            passenger_count=passenger_count,
            estimated_fare=estimated_fare,
            status=BookingStatus.pending,
            notes=notes.strip() if notes else None,
            share_token=secrets.token_urlsafe(12),
            scheduled_at=sched_dt,
            require_customer_confirmation=require_customer_confirmation,
        )
        db.add(booking)
        db.flush()

        notified_user_ids: List[int] = []
        for rank, (driver, dist_to_pickup) in enumerate(candidates[:max_candidates], start=1):
            db.add(
                BookingRequest(
                    booking_id=booking.id,
                    driver_id=driver.id,
                    status=BookingRequestStatus.pending,
                    distance_to_pickup_km=dist_to_pickup,
                    priority_rank=rank,
                )
            )
            notified_user_ids.append(driver.user_id)

        db.add(
            Payment(
                booking_id=booking.id,
                amount=estimated_fare,
                payment_method=payment_method,
                status=PaymentStatus.pending,
            )
        )
        db.commit()
        return load_booking_full(db, booking.id), notified_user_ids
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def accept_booking_request_transactionally(
    db: Session,
    driver_id: int,
    request_id: int,
) -> Booking:
    """
    Atomically accepts a booking request using PostgreSQL row-level locks
    (`SELECT ... FOR UPDATE`) on both the Driver and Booking rows.
    """
    try:
        locked_driver = (
            db.query(Driver)
            .filter(Driver.id == driver_id)
            .with_for_update()
            .first()
        )
        if not locked_driver:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Driver profile not found.")

        if locked_driver.approval_status != ApprovalStatus.approved:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Driver approval by Admin is required before accepting bookings.",
            )

        if not locked_driver.is_online:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You must be online to accept booking requests.",
            )

        booking_req = (
            db.query(BookingRequest)
            .filter(
                BookingRequest.id == request_id,
                BookingRequest.driver_id == locked_driver.id,
            )
            .with_for_update()
            .first()
        )
        if not booking_req:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Booking request not found.",
            )

        locked_booking = (
            db.query(Booking)
            .filter(Booking.id == booking_req.booking_id)
            .with_for_update()
            .first()
        )
        if not locked_booking:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found.")

        if locked_booking.status != BookingStatus.pending or locked_booking.driver_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This booking has already been accepted or cancelled.",
            )

        if booking_req.status != BookingRequestStatus.pending:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Booking request is already {booking_req.status.value}.",
            )

        # Enforce active-ride & schedule-overlap conflict checks for the driver
        now = utcnow()
        if locked_booking.scheduled_at is None:
            if driver_has_active_booking(db, locked_driver.id):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="You already have an active booking. Complete it before accepting another.",
                )
        else:
            new_start = (
                locked_booking.scheduled_at
                if locked_booking.scheduled_at.tzinfo
                else locked_booking.scheduled_at.replace(tzinfo=timezone.utc)
            )
            new_vt_code = locked_booking.vehicle_type.code if locked_booking.vehicle_type else None
            new_trip_min = estimate_travel_minutes(locked_booking.distance_km, new_vt_code) or 15
            new_win_start = new_start - timedelta(minutes=15)
            new_win_end = new_start + timedelta(minutes=new_trip_min + 15)

            existing_driver_bookings = (
                db.query(Booking)
                .options(joinedload(Booking.vehicle_type))
                .filter(
                    Booking.driver_id == locked_driver.id,
                    Booking.status.in_(ACTIVE_BOOKING_STATUSES),
                )
                .all()
            )
            for ex in existing_driver_bookings:
                if ex.scheduled_at is None:
                    # Driver is on an immediate active trip right now
                    if new_start <= now + timedelta(minutes=30):
                        raise HTTPException(
                            status_code=status.HTTP_409_CONFLICT,
                            detail="You are currently on an active trip and cannot accept an order starting within 30 minutes.",
                        )
                else:
                    ex_start = (
                        ex.scheduled_at
                        if ex.scheduled_at.tzinfo
                        else ex.scheduled_at.replace(tzinfo=timezone.utc)
                    )
                    ex_vt_code = ex.vehicle_type.code if ex.vehicle_type else None
                    ex_trip_min = estimate_travel_minutes(ex.distance_km, ex_vt_code) or 15
                    ex_win_start = ex_start - timedelta(minutes=15)
                    ex_win_end = ex_start + timedelta(minutes=ex_trip_min + 15)

                    if new_win_start < ex_win_end and ex_win_start < new_win_end:
                        raise HTTPException(
                            status_code=status.HTTP_409_CONFLICT,
                            detail=(
                                f"Time conflict! You already accepted order #{ex.id} "
                                f"scheduled around the same time."
                            ),
                        )

        locked_booking.driver_id = locked_driver.id
        locked_booking.status = BookingStatus.accepted
        locked_booking.accepted_at = now

        booking_req.status = BookingRequestStatus.accepted
        booking_req.responded_at = now

        (
            db.query(BookingRequest)
            .filter(
                BookingRequest.booking_id == locked_booking.id,
                BookingRequest.id != booking_req.id,
                BookingRequest.status == BookingRequestStatus.pending,
            )
            .update(
                {
                    BookingRequest.status: BookingRequestStatus.expired,
                    BookingRequest.responded_at: now,
                },
                synchronize_session=False,
            )
        )

        db.commit()
        return load_booking_full(db, locked_booking.id)
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def reject_booking_request(
    db: Session,
    driver_id: int,
    request_id: int,
) -> Tuple[BookingRequest, Booking, List[int], bool]:
    """
    Rejects a driver's booking request. If no pending requests remain for a Smart Booking,
    automatically finds and dispatches to the next best eligible driver(s) not yet tried.
    Returns: (rejected_request, updated_booking, newly_notified_driver_user_ids, was_cancelled)
    """
    try:
        booking_req = (
            db.query(BookingRequest)
            .filter(
                BookingRequest.id == request_id,
                BookingRequest.driver_id == driver_id,
            )
            .with_for_update()
            .first()
        )
        if not booking_req:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking request not found.")
        if booking_req.status != BookingRequestStatus.pending:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Booking request is already {booking_req.status.value}.",
            )

        booking = (
            db.query(Booking)
            .filter(Booking.id == booking_req.booking_id)
            .with_for_update()
            .first()
        )
        if not booking:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found.")

        now = utcnow()
        booking_req.status = BookingRequestStatus.rejected
        booking_req.responded_at = now

        remaining = (
            db.query(BookingRequest)
            .filter(
                BookingRequest.booking_id == booking.id,
                BookingRequest.id != booking_req.id,
                BookingRequest.status == BookingRequestStatus.pending,
            )
            .count()
        )

        reassigned_user_ids: List[int] = []
        was_cancelled = False

        if remaining == 0 and booking.status == BookingStatus.pending:
            if booking.booking_mode == BookingMode.smart:
                already_tried_rows = (
                    db.query(BookingRequest.driver_id)
                    .filter(BookingRequest.booking_id == booking.id)
                    .all()
                )
                already_tried_ids = {r[0] for r in already_tried_rows}
                max_rank = (
                    db.query(func.coalesce(func.max(BookingRequest.priority_rank), 0))
                    .filter(BookingRequest.booking_id == booking.id)
                    .scalar()
                    or 0
                )

                next_candidates = find_available_drivers(
                    db,
                    vehicle_type_id=booking.vehicle_type_id,
                    pickup_lat=booking.pickup_lat,
                    pickup_lng=booking.pickup_lng,
                    exclude_driver_ids=already_tried_ids,
                )

                if next_candidates:
                    for offset, (next_drv, dist_km) in enumerate(next_candidates[:3], start=1):
                        db.add(
                            BookingRequest(
                                booking_id=booking.id,
                                driver_id=next_drv.id,
                                status=BookingRequestStatus.pending,
                                distance_to_pickup_km=dist_km,
                                priority_rank=max_rank + offset,
                            )
                        )
                        reassigned_user_ids.append(next_drv.user_id)
                else:
                    booking.status = BookingStatus.cancelled
                    booking.cancelled_at = now
                    booking.cancelled_by = "system"
                    booking.cancellation_reason = "No other available drivers accepted the request."
                    was_cancelled = True
            else:
                booking.status = BookingStatus.cancelled
                booking.cancelled_at = now
                booking.cancelled_by = "driver"
                booking.cancellation_reason = "Selected driver declined the booking request."
                was_cancelled = True

        db.commit()
        db.refresh(booking_req)
        return booking_req, load_booking_full(db, booking.id), reassigned_user_ids, was_cancelled
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


ALLOWED_DRIVER_TRANSITIONS = {
    BookingStatus.accepted: {BookingStatus.driver_arrived, BookingStatus.in_progress, BookingStatus.cancelled},
    BookingStatus.driver_arrived: {BookingStatus.in_progress, BookingStatus.cancelled},
    BookingStatus.in_progress: {BookingStatus.completed},
}


def update_trip_status(
    db: Session,
    driver_id: int,
    booking_id: int,
    new_status: BookingStatus,
    reason: Optional[str] = None,
) -> Booking:
    booking = (
        db.query(Booking)
        .filter(Booking.id == booking_id, Booking.driver_id == driver_id)
        .with_for_update()
        .first()
    )
    if not booking:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Trip not found for this driver.",
        )

    allowed = ALLOWED_DRIVER_TRANSITIONS.get(booking.status, set())
    if new_status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot transition trip from '{booking.status.value}' to '{new_status.value}'.",
        )

    now = utcnow()

    # Prevent driver from marking arrived / starting a scheduled trip more than 15 min early
    if (
        new_status in (BookingStatus.driver_arrived, BookingStatus.in_progress)
        and booking.scheduled_at is not None
    ):
        sched = (
            booking.scheduled_at
            if booking.scheduled_at.tzinfo
            else booking.scheduled_at.replace(tzinfo=timezone.utc)
        )
        if now < sched - timedelta(minutes=15):
            mins_remaining = int(round((sched - now).total_seconds() / 60.0))
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Too early for scheduled pickup ({mins_remaining} min remaining). "
                    "You can mark arrived within 15 minutes before the scheduled time."
                ),
            )

    if new_status == BookingStatus.cancelled:
        booking.status = BookingStatus.cancelled
        booking.pending_confirmation_status = None
        booking.cancelled_at = now
        booking.cancelled_by = "driver"
        booking.cancellation_reason = (reason or "Cancelled by driver.").strip()
    elif booking.require_customer_confirmation:
        # Dual-confirmation handshake: store requested next state until customer confirms
        booking.pending_confirmation_status = new_status.value
    else:
        # Driver direct update mode (customer opted out of dual confirmation)
        booking.status = new_status
        booking.pending_confirmation_status = None
        if new_status == BookingStatus.in_progress:
            booking.started_at = now
        elif new_status == BookingStatus.completed:
            booking.completed_at = now
            booking.final_fare = booking.estimated_fare
            driver = db.query(Driver).filter(Driver.id == driver_id).first()
            if driver:
                driver.total_trips = (driver.total_trips or 0) + 1
            payment = db.query(Payment).filter(Payment.booking_id == booking.id).first()
            if payment:
                payment.amount = booking.final_fare
                payment.status = PaymentStatus.paid
                payment.paid_at = now

    db.commit()
    return load_booking_full(db, booking.id)


def confirm_trip_status_by_customer(
    db: Session,
    customer_id: int,
    booking_id: int,
) -> Tuple[Booking, Optional[int]]:
    booking = (
        db.query(Booking)
        .filter(Booking.id == booking_id, Booking.customer_id == customer_id)
        .with_for_update()
        .first()
    )
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found.")
    if not booking.pending_confirmation_status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No pending status update from driver to confirm.",
        )

    next_status = BookingStatus(booking.pending_confirmation_status)
    now = utcnow()
    booking.status = next_status
    booking.pending_confirmation_status = None

    driver_user_id: Optional[int] = None
    driver = db.query(Driver).filter(Driver.id == booking.driver_id).first() if booking.driver_id else None
    if driver:
        driver_user_id = driver.user_id

    if next_status == BookingStatus.in_progress:
        booking.started_at = now
    elif next_status == BookingStatus.completed:
        booking.completed_at = now
        booking.final_fare = booking.estimated_fare
        if driver:
            driver.total_trips = (driver.total_trips or 0) + 1
        payment = db.query(Payment).filter(Payment.booking_id == booking.id).first()
        if payment:
            payment.amount = booking.final_fare
            payment.status = PaymentStatus.paid
            payment.paid_at = now

    db.commit()
    return load_booking_full(db, booking.id), driver_user_id


def cancel_booking_by_customer(
    db: Session,
    customer_id: int,
    booking_id: int,
    reason: Optional[str] = None,
) -> Tuple[Booking, List[int]]:
    booking = (
        db.query(Booking)
        .filter(Booking.id == booking_id, Booking.customer_id == customer_id)
        .with_for_update()
        .first()
    )
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found.")

    if booking.status not in (BookingStatus.pending, BookingStatus.accepted, BookingStatus.driver_arrived):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel a booking that is already '{booking.status.value}'.",
        )

    # Collect driver user_ids to notify via WebSocket
    notify_driver_user_ids: List[int] = []
    if booking.driver_id:
        drv = db.query(Driver).filter(Driver.id == booking.driver_id).first()
        if drv:
            notify_driver_user_ids.append(drv.user_id)
    pending_reqs = (
        db.query(BookingRequest)
        .options(joinedload(BookingRequest.driver))
        .filter(
            BookingRequest.booking_id == booking.id,
            BookingRequest.status == BookingRequestStatus.pending,
        )
        .all()
    )
    for pr in pending_reqs:
        if pr.driver:
            notify_driver_user_ids.append(pr.driver.user_id)

    now = utcnow()
    booking.status = BookingStatus.cancelled
    booking.cancelled_at = now
    booking.cancelled_by = "customer"
    booking.cancellation_reason = (reason or "Cancelled by customer.").strip()

    (
        db.query(BookingRequest)
        .filter(
            BookingRequest.booking_id == booking.id,
            BookingRequest.status == BookingRequestStatus.pending,
        )
        .update(
            {
                BookingRequest.status: BookingRequestStatus.cancelled,
                BookingRequest.responded_at: now,
            },
            synchronize_session=False,
        )
    )
    db.commit()
    return load_booking_full(db, booking.id), notify_driver_user_ids


def submit_booking_review(
    db: Session,
    customer_id: int,
    booking_id: int,
    rating: int,
    comment: Optional[str],
) -> Booking:
    booking = (
        db.query(Booking)
        .filter(Booking.id == booking_id, Booking.customer_id == customer_id)
        .first()
    )
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found.")
    if booking.status != BookingStatus.completed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You can only review completed trips.",
        )
    if not booking.driver_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Booking has no assigned driver.")

    existing = db.query(Review).filter(Review.booking_id == booking.id).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This trip has already been reviewed.")

    review = Review(
        booking_id=booking.id,
        customer_id=customer_id,
        driver_id=booking.driver_id,
        rating=rating,
        comment=comment.strip() if comment else None,
    )
    db.add(review)
    db.flush()

    avg_rating = (
        db.query(func.avg(Review.rating))
        .filter(Review.driver_id == booking.driver_id)
        .scalar()
    )
    driver = db.query(Driver).filter(Driver.id == booking.driver_id).first()
    if driver and avg_rating is not None:
        driver.rating_avg = round(float(avg_rating), 2)

    db.commit()
    return load_booking_full(db, booking.id)
