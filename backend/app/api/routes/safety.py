from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models import Booking, Driver, SafetyAlert, User, UserRole, Vehicle
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/safety", tags=["Safety & Accident Detection"])


class SafetyAlertCreateRequest(BaseModel):
    booking_id: int
    alert_type: str = Field(default="manual_sos", max_length=40)  # accident_sensor | manual_sos
    severity: str = Field(default="critical", max_length=20)
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    g_force: Optional[float] = None
    tilt_deg: Optional[float] = None
    message: Optional[str] = Field(default=None, max_length=500)


def serialize_safety_alert(alert: SafetyAlert) -> dict:
    b = alert.booking
    drv = b.driver if b else None
    drv_user = drv.user if drv else None
    veh = drv.vehicle if drv else None
    cust = b.customer if b else None
    return {
        "id": alert.id,
        "booking_id": alert.booking_id,
        "reported_by_role": alert.reported_by_role,
        "alert_type": alert.alert_type,
        "severity": alert.severity,
        "latitude": alert.latitude,
        "longitude": alert.longitude,
        "g_force": alert.g_force,
        "tilt_deg": alert.tilt_deg,
        "message": alert.message,
        "status": alert.status,
        "created_at": alert.created_at.isoformat() if alert.created_at else None,
        "resolved_at": alert.resolved_at.isoformat() if alert.resolved_at else None,
        "pickup_address": b.pickup_address if b else None,
        "destination_address": b.destination_address if b else None,
        "booking_status": b.status.value if b else None,
        "customer_name": cust.full_name if cust else None,
        "customer_phone": cust.phone if cust else None,
        "driver_name": drv_user.full_name if drv_user else None,
        "driver_phone": drv_user.phone if drv_user else None,
        "plate_number": veh.plate_number if veh else None,
    }


@router.post("/alerts", status_code=status.HTTP_201_CREATED)
async def create_safety_alert(
    payload: SafetyAlertCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = (
        db.query(Booking)
        .options(
            joinedload(Booking.customer),
            joinedload(Booking.driver).joinedload(Driver.user),
            joinedload(Booking.driver).joinedload(Driver.location),
            joinedload(Booking.driver).joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
        )
        .filter(Booking.id == payload.booking_id)
        .first()
    )
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found.")

    # Verify caller belongs to this booking (or is admin)
    if current_user.role == UserRole.customer and booking.customer_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == UserRole.driver:
        drv_id = current_user.driver_profile.id if current_user.driver_profile else None
        if booking.driver_id != drv_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    lat = payload.latitude
    lng = payload.longitude
    if lat is None or lng is None:
        if booking.driver and booking.driver.location:
            lat = booking.driver.location.latitude
            lng = booking.driver.location.longitude
        else:
            lat = booking.pickup_lat
            lng = booking.pickup_lng

    default_msg = (
        f"Possible accident detected by phone sensors (G-force: {payload.g_force or 0:.1f}G)"
        if payload.alert_type == "accident_sensor"
        else f"Emergency SOS triggered by {current_user.role.value} ({current_user.full_name})"
    )

    alert = SafetyAlert(
        booking_id=booking.id,
        reported_by_user_id=current_user.id,
        reported_by_role=current_user.role.value,
        alert_type=payload.alert_type,
        severity=payload.severity,
        latitude=lat,
        longitude=lng,
        g_force=payload.g_force,
        tilt_deg=payload.tilt_deg,
        message=payload.message or default_msg,
        status="active",
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)
    alert.booking = booking

    serialized = serialize_safety_alert(alert)

    # Broadcast immediately to all Admins + the other party on this ride
    admin_ids = [
        u.id for u in db.query(User.id).filter(User.role == UserRole.admin, User.is_active.is_(True)).all()
    ]
    notify_ids = set(admin_ids)
    notify_ids.add(booking.customer_id)
    if booking.driver and booking.driver.user_id:
        notify_ids.add(booking.driver.user_id)

    await ws_manager.send_to_users(notify_ids, "safety_alert", serialized)
    return serialized


@router.get("/alerts")
def list_safety_alerts(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    _: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    q = (
        db.query(SafetyAlert)
        .options(
            joinedload(SafetyAlert.booking).joinedload(Booking.customer),
            joinedload(SafetyAlert.booking).joinedload(Booking.driver).joinedload(Driver.user),
            joinedload(SafetyAlert.booking).joinedload(Booking.driver).joinedload(Driver.vehicle),
        )
        .order_by(SafetyAlert.created_at.desc())
    )
    if status_filter in ("active", "resolved"):
        q = q.filter(SafetyAlert.status == status_filter)
    return [serialize_safety_alert(a) for a in q.limit(100).all()]


@router.patch("/alerts/{alert_id}/resolve")
async def resolve_safety_alert(
    alert_id: int,
    admin_user: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    alert = (
        db.query(SafetyAlert)
        .options(
            joinedload(SafetyAlert.booking).joinedload(Booking.customer),
            joinedload(SafetyAlert.booking).joinedload(Booking.driver).joinedload(Driver.user),
            joinedload(SafetyAlert.booking).joinedload(Booking.driver).joinedload(Driver.vehicle),
        )
        .filter(SafetyAlert.id == alert_id)
        .first()
    )
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    alert.status = "resolved"
    alert.resolved_at = datetime.now(timezone.utc)
    alert.resolved_by_admin_id = admin_user.id
    db.commit()
    return serialize_safety_alert(alert)
