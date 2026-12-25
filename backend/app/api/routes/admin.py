from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.core.database import get_db
from app.models import (
    ApprovalStatus,
    Booking,
    BookingMode,
    BookingStatus,
    Driver,
    Payment,
    PaymentStatus,
    User,
    UserRole,
    Vehicle,
    VehicleType,
)
from app.schemas.admin import (
    AdminStatsResponse,
    CustomerStatusUpdateRequest,
    CustomerSummaryResponse,
    DriverApprovalRequest,
    VehicleTypeStat,
)
from app.schemas.booking import BookingResponse
from app.schemas.driver import DriverProfileResponse
from app.services.booking_service import (
    ACTIVE_BOOKING_STATUSES,
    build_booking_response,
    build_driver_profile_response,
    get_busy_driver_ids,
)

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/stats", response_model=AdminStatsResponse)
def get_admin_stats(
    _: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    total_users = db.query(func.count(User.id)).scalar() or 0
    total_customers = db.query(func.count(User.id)).filter(User.role == UserRole.customer).scalar() or 0
    total_drivers = db.query(func.count(Driver.id)).scalar() or 0
    approved_drivers = (
        db.query(func.count(Driver.id))
        .filter(Driver.approval_status == ApprovalStatus.approved)
        .scalar()
        or 0
    )
    pending_drivers = (
        db.query(func.count(Driver.id))
        .filter(Driver.approval_status == ApprovalStatus.pending)
        .scalar()
        or 0
    )
    rejected_drivers = (
        db.query(func.count(Driver.id))
        .filter(Driver.approval_status == ApprovalStatus.rejected)
        .scalar()
        or 0
    )
    online_drivers = (
        db.query(func.count(Driver.id))
        .filter(Driver.approval_status == ApprovalStatus.approved, Driver.is_online.is_(True))
        .scalar()
        or 0
    )

    total_bookings = db.query(func.count(Booking.id)).scalar() or 0
    pending_bookings = (
        db.query(func.count(Booking.id)).filter(Booking.status == BookingStatus.pending).scalar() or 0
    )
    active_bookings = (
        db.query(func.count(Booking.id)).filter(Booking.status.in_(ACTIVE_BOOKING_STATUSES)).scalar()
        or 0
    )
    completed_bookings = (
        db.query(func.count(Booking.id)).filter(Booking.status == BookingStatus.completed).scalar()
        or 0
    )
    cancelled_bookings = (
        db.query(func.count(Booking.id)).filter(Booking.status == BookingStatus.cancelled).scalar()
        or 0
    )

    total_revenue = (
        db.query(func.coalesce(func.sum(Payment.amount), Decimal("0.00")))
        .filter(Payment.status == PaymentStatus.paid)
        .scalar()
        or Decimal("0.00")
    )

    vehicle_types = db.query(VehicleType).order_by(VehicleType.id.asc()).all()
    vt_stats: List[VehicleTypeStat] = []
    for vt in vehicle_types:
        b_count = db.query(func.count(Booking.id)).filter(Booking.vehicle_type_id == vt.id).scalar() or 0
        d_count = db.query(func.count(Vehicle.id)).filter(Vehicle.vehicle_type_id == vt.id).scalar() or 0
        vt_stats.append(
            VehicleTypeStat(
                code=vt.code,
                name=vt.name,
                bookings_count=b_count,
                drivers_count=d_count,
            )
        )

    manual_count = (
        db.query(func.count(Booking.id)).filter(Booking.booking_mode == BookingMode.manual).scalar() or 0
    )
    smart_count = (
        db.query(func.count(Booking.id)).filter(Booking.booking_mode == BookingMode.smart).scalar() or 0
    )

    return AdminStatsResponse(
        total_users=total_users,
        total_customers=total_customers,
        total_drivers=total_drivers,
        approved_drivers=approved_drivers,
        pending_drivers=pending_drivers,
        rejected_drivers=rejected_drivers,
        online_drivers=online_drivers,
        total_bookings=total_bookings,
        pending_bookings=pending_bookings,
        active_bookings=active_bookings,
        completed_bookings=completed_bookings,
        cancelled_bookings=cancelled_bookings,
        total_revenue=Decimal(total_revenue),
        bookings_by_vehicle_type=vt_stats,
        bookings_by_mode={"manual": manual_count, "smart": smart_count},
    )


@router.get("/drivers", response_model=List[DriverProfileResponse])
def list_all_drivers(
    approval_status: Optional[ApprovalStatus] = Query(default=None),
    _: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    busy_ids = get_busy_driver_ids(db)
    query = (
        db.query(Driver)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Driver.location),
        )
        .order_by(Driver.created_at.desc())
    )
    if approval_status:
        query = query.filter(Driver.approval_status == approval_status)

    return [build_driver_profile_response(d, has_active=(d.id in busy_ids)) for d in query.all()]


@router.patch("/drivers/{driver_id}/approval", response_model=DriverProfileResponse)
def update_driver_approval(
    driver_id: int,
    payload: DriverApprovalRequest,
    admin_user: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    driver = (
        db.query(Driver)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Driver.location),
        )
        .filter(Driver.id == driver_id)
        .first()
    )
    if not driver:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Driver not found.")

    driver.approval_status = payload.approval_status
    if payload.approval_status == ApprovalStatus.approved:
        driver.approved_by = admin_user.id
        driver.approved_at = datetime.now(timezone.utc)
    else:
        driver.is_online = False
        if payload.approval_status == ApprovalStatus.rejected:
            driver.approved_by = admin_user.id
            driver.approved_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(driver)
    busy_ids = get_busy_driver_ids(db)
    return build_driver_profile_response(driver, has_active=(driver.id in busy_ids))


@router.get("/customers", response_model=List[CustomerSummaryResponse])
def list_customers(
    _: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(User, func.count(Booking.id).label("total_bookings"))
        .outerjoin(Booking, Booking.customer_id == User.id)
        .filter(User.role == UserRole.customer)
        .group_by(User.id)
        .order_by(User.created_at.desc())
        .all()
    )
    return [
        CustomerSummaryResponse(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            phone=user.phone,
            is_active=user.is_active,
            created_at=user.created_at,
            total_bookings=total_bookings,
        )
        for user, total_bookings in rows
    ]


@router.patch("/customers/{customer_id}/status", response_model=CustomerSummaryResponse)
def update_customer_status(
    customer_id: int,
    payload: CustomerStatusUpdateRequest,
    _: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    customer = (
        db.query(User)
        .filter(User.id == customer_id, User.role == UserRole.customer)
        .first()
    )
    if not customer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")

    customer.is_active = payload.is_active
    db.commit()
    db.refresh(customer)
    total_bookings = db.query(func.count(Booking.id)).filter(Booking.customer_id == customer.id).scalar() or 0
    return CustomerSummaryResponse(
        id=customer.id,
        full_name=customer.full_name,
        email=customer.email,
        phone=customer.phone,
        is_active=customer.is_active,
        created_at=customer.created_at,
        total_bookings=total_bookings,
    )


@router.get("/bookings", response_model=List[BookingResponse])
def list_all_bookings(
    booking_status: Optional[BookingStatus] = Query(default=None, alias="status"),
    _: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Booking)
        .options(
            joinedload(Booking.customer),
            joinedload(Booking.driver).joinedload(Driver.user),
            joinedload(Booking.driver).joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(Booking.vehicle_type),
            joinedload(Booking.payment),
            joinedload(Booking.review),
            joinedload(Booking.booking_requests),
        )
        .order_by(Booking.created_at.desc())
    )
    if booking_status:
        query = query.filter(Booking.status == booking_status)

    return [build_booking_response(b) for b in query.all()]
