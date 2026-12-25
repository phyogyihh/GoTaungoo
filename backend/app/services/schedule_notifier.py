import asyncio
from datetime import datetime, timedelta, timezone
from typing import Set

from sqlalchemy.orm import joinedload

from app.core.database import SessionLocal
from app.models import (
    Booking,
    BookingRequest,
    BookingRequestStatus,
    BookingStatus,
    Driver,
    SafetyAlert,
    User,
    UserRole,
)
from app.services.booking_service import estimate_travel_minutes, haversine_km
from app.services.ws_manager import ws_manager

NEAR_WINDOW_MINUTES = 15
POLL_INTERVAL_SECONDS = 20


def _collect_target_user_ids(booking: Booking) -> Set[int]:
    user_ids: Set[int] = {booking.customer_id}
    if booking.driver and booking.driver.user_id:
        user_ids.add(booking.driver.user_id)
    elif booking.status == BookingStatus.pending:
        for req in booking.booking_requests or []:
            if req.status == BookingRequestStatus.pending and req.driver and req.driver.user_id:
                user_ids.add(req.driver.user_id)
    return user_ids


async def check_scheduled_booking_reminders() -> None:
    now = datetime.now(timezone.utc)
    near_cutoff = now + timedelta(minutes=NEAR_WINDOW_MINUTES)

    db = SessionLocal()
    notifications_to_send = []
    try:
        bookings = (
            db.query(Booking)
            .options(
                joinedload(Booking.driver),
                joinedload(Booking.booking_requests).joinedload(BookingRequest.driver),
            )
            .filter(
                Booking.scheduled_at.isnot(None),
                Booking.status.in_(
                    (
                        BookingStatus.pending,
                        BookingStatus.accepted,
                        BookingStatus.driver_arrived,
                    )
                ),
                (Booking.reminder_near_sent.is_(False)) | (Booking.reminder_due_sent.is_(False)),
            )
            .all()
        )

        changed = False
        for b in bookings:
            sched = b.scheduled_at
            if sched is None:
                continue
            if sched.tzinfo is None:
                sched = sched.replace(tzinfo=timezone.utc)

            # 1. Exact pickup time reached
            if now >= sched and not b.reminder_due_sent:
                b.reminder_due_sent = True
                b.reminder_near_sent = True
                changed = True
                notifications_to_send.append(
                    (
                        _collect_target_user_ids(b),
                        "schedule_time_reached",
                        {
                            "booking_id": b.id,
                            "pickup_address": b.pickup_address,
                            "destination_address": b.destination_address,
                            "scheduled_at": sched.isoformat(),
                        },
                    )
                )
            # 2. Near pickup time (within 15 minutes)
            elif now < sched <= near_cutoff and not b.reminder_near_sent:
                b.reminder_near_sent = True
                changed = True
                mins_left = max(1, int(round((sched - now).total_seconds() / 60.0)))
                notifications_to_send.append(
                    (
                        _collect_target_user_ids(b),
                        "schedule_reminder_near",
                        {
                            "booking_id": b.id,
                            "pickup_address": b.pickup_address,
                            "destination_address": b.destination_address,
                            "scheduled_at": sched.isoformat(),
                            "minutes_left": mins_left,
                        },
                    )
                )

        if changed:
            db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()

    for user_ids, event_type, payload in notifications_to_send:
        await ws_manager.send_to_users(user_ids, event_type, payload)


async def check_trip_safety_anomalies() -> None:
    """Server-side Map & Time Anomaly Watchdog for active in_progress trips."""
    now = datetime.now(timezone.utc)
    db = SessionLocal()
    alerts_to_broadcast = []
    try:
        active_trips = (
            db.query(Booking)
            .options(
                joinedload(Booking.customer),
                joinedload(Booking.vehicle_type),
                joinedload(Booking.driver).joinedload(Driver.user),
                joinedload(Booking.driver).joinedload(Driver.location),
                joinedload(Booking.driver).joinedload(Driver.vehicle),
            )
            .filter(Booking.status == BookingStatus.in_progress, Booking.started_at.isnot(None))
            .all()
        )
        if not active_trips:
            return

        admin_ids = {
            u.id for u in db.query(User.id).filter(User.role == UserRole.admin, User.is_active.is_(True)).all()
        }
        changed = False
        for b in active_trips:
            existing = (
                db.query(SafetyAlert)
                .filter(
                    SafetyAlert.booking_id == b.id,
                    SafetyAlert.status == "active",
                    SafetyAlert.alert_type.in_(("time_delay", "route_deviation")),
                )
                .first()
            )
            if existing:
                continue

            started = b.started_at if b.started_at.tzinfo else b.started_at.replace(tzinfo=timezone.utc)
            elapsed_min = (now - started).total_seconds() / 60.0
            vt_code = b.vehicle_type.code if b.vehicle_type else None
            est_min = max(10, estimate_travel_minutes(b.distance_km or 2.0, vt_code))
            threshold_min = max(20.0, est_min * 2.0)

            alert_type = None
            alert_msg = None
            lat = b.pickup_lat
            lng = b.pickup_lng
            if b.driver and b.driver.location:
                lat = b.driver.location.latitude
                lng = b.driver.location.longitude
                dist_from_pickup = haversine_km(lat, lng, b.pickup_lat, b.pickup_lng)
                dist_from_dest = haversine_km(lat, lng, b.destination_lat, b.destination_lng)
                route_span = max(1.0, b.distance_km or 1.0)
                if dist_from_pickup > route_span + 3.0 and dist_from_dest > route_span + 3.0:
                    alert_type = "route_deviation"
                    alert_msg = f"Route deviation detected on Ride {b.id}: driver GPS is >3 km off planned corridor."

            if alert_type is None and elapsed_min > threshold_min:
                alert_type = "time_delay"
                alert_msg = (
                    f"Unusual trip duration on Ride {b.id}: {int(elapsed_min)} min elapsed "
                    f"(estimated ~{est_min} min)."
                )

            if alert_type:
                alert = SafetyAlert(
                    booking_id=b.id,
                    reported_by_role="system",
                    alert_type=alert_type,
                    severity="warning",
                    latitude=lat,
                    longitude=lng,
                    message=alert_msg,
                    status="active",
                )
                db.add(alert)
                db.flush()
                changed = True
                notify = set(admin_ids) | {b.customer_id}
                if b.driver and b.driver.user_id:
                    notify.add(b.driver.user_id)
                alerts_to_broadcast.append(
                    (
                        notify,
                        {
                            "id": alert.id,
                            "booking_id": b.id,
                            "alert_type": alert_type,
                            "severity": "warning",
                            "latitude": lat,
                            "longitude": lng,
                            "message": alert_msg,
                            "status": "active",
                            "driver_name": b.driver.user.full_name if b.driver and b.driver.user else None,
                            "customer_name": b.customer.full_name if b.customer else None,
                        },
                    )
                )

        if changed:
            db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()

    for user_ids, payload in alerts_to_broadcast:
        await ws_manager.send_to_users(user_ids, "safety_alert", payload)


async def schedule_reminder_loop() -> None:
    while True:
        try:
            await check_scheduled_booking_reminders()
            await check_trip_safety_anomalies()
        except asyncio.CancelledError:
            raise
        except Exception:
            pass
        await asyncio.sleep(POLL_INTERVAL_SECONDS)
