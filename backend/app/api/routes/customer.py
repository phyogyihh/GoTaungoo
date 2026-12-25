from decimal import Decimal
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.models import ApprovalStatus, Driver, FavoriteDriver, User, UserRole, Vehicle, VehicleType
from app.schemas.driver import AvailableDriverResponse, VehicleTypeResponse
from app.services.booking_service import (
    build_vehicle_response,
    calculate_fare,
    get_busy_driver_ids,
    haversine_km,
    list_available_driver_responses,
)

router = APIRouter(prefix="/customer", tags=["Customer"])


@router.get("/vehicle-types", response_model=List[VehicleTypeResponse])
def get_vehicle_types(db: Session = Depends(get_db)):
    return db.query(VehicleType).order_by(VehicleType.id.asc()).all()


@router.get("/driver-directory")
def get_driver_directory(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all approved drivers grouped by vehicle category for offline phone-call fallback."""
    vehicle_types = db.query(VehicleType).order_by(VehicleType.id.asc()).all()
    approved_drivers = (
        db.query(Driver)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
        )
        .filter(Driver.approval_status == ApprovalStatus.approved)
        .order_by(Driver.is_online.desc(), Driver.rating_avg.desc())
        .all()
    )

    grouped = {
        vt.id: {
            "vehicle_type_id": vt.id,
            "vehicle_type_code": vt.code,
            "vehicle_type_name": vt.name,
            "capacity": vt.capacity,
            "base_fare": float(vt.base_fare),
            "per_km_rate": float(vt.per_km_rate),
            "drivers": [],
        }
        for vt in vehicle_types
    }

    for drv in approved_drivers:
        if not drv.user or not drv.user.is_active or not drv.vehicle:
            continue
        vt_id = drv.vehicle.vehicle_type_id
        if vt_id not in grouped:
            continue
        grouped[vt_id]["drivers"].append(
            {
                "driver_id": drv.id,
                "full_name": drv.user.full_name,
                "phone": drv.user.phone,
                "profile_photo_url": drv.user.profile_photo_url,
                "rating_avg": round(drv.rating_avg or 5.0, 2),
                "total_trips": drv.total_trips,
                "is_online": drv.is_online,
                "plate_number": drv.vehicle.plate_number,
                "vehicle_model": f"{drv.vehicle.brand} {drv.vehicle.model}".strip(),
                "vehicle_color": drv.vehicle.color,
            }
        )

    return list(grouped.values())


@router.get("/available-drivers", response_model=List[AvailableDriverResponse])
def get_available_drivers(
    vehicle_type_id: Optional[int] = Query(default=None),
    pickup_lat: Optional[float] = Query(default=None, ge=-90, le=90),
    pickup_lng: Optional[float] = Query(default=None, ge=-180, le=180),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_available_driver_responses(
        db=db,
        vehicle_type_id=vehicle_type_id,
        pickup_lat=pickup_lat,
        pickup_lng=pickup_lng,
    )


@router.get("/estimate-fare")
def estimate_fare(
    vehicle_type_id: int = Query(...),
    pickup_lat: float = Query(..., ge=-90, le=90),
    pickup_lng: float = Query(..., ge=-180, le=180),
    destination_lat: float = Query(..., ge=-90, le=90),
    destination_lng: float = Query(..., ge=-180, le=180),
    db: Session = Depends(get_db),
):
    vt = db.query(VehicleType).filter(VehicleType.id == vehicle_type_id).first()
    if not vt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle type not found.")
    distance_km = max(0.5, haversine_km(pickup_lat, pickup_lng, destination_lat, destination_lng))
    fare: Decimal = calculate_fare(vt, distance_km)
    return {
        "vehicle_type_id": vt.id,
        "vehicle_type_name": vt.name,
        "base_fare": float(vt.base_fare),
        "per_km_rate": float(vt.per_km_rate),
        "distance_km": distance_km,
        "estimated_fare": float(fare),
        "currency": "MMK",
    }


@router.get("/favorites")
def list_favorite_drivers(
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    busy_ids = get_busy_driver_ids(db)
    favs = (
        db.query(FavoriteDriver)
        .options(
            joinedload(FavoriteDriver.driver).joinedload(Driver.user),
            joinedload(FavoriteDriver.driver).joinedload(Driver.vehicle).joinedload(Vehicle.vehicle_type),
            joinedload(FavoriteDriver.driver).joinedload(Driver.location),
        )
        .filter(FavoriteDriver.customer_id == current_user.id)
        .order_by(FavoriteDriver.created_at.desc())
        .all()
    )
    items = []
    for f in favs:
        d = f.driver
        if not d or not d.user or d.approval_status != ApprovalStatus.approved:
            continue
        items.append(
            {
                "driver_id": d.id,
                "full_name": d.user.full_name,
                "phone": d.user.phone,
                "profile_photo_url": d.user.profile_photo_url,
                "rating_avg": round(d.rating_avg or 5.0, 2),
                "total_trips": d.total_trips,
                "is_online": d.is_online,
                "is_busy": d.id in busy_ids,
                "vehicle": build_vehicle_response(d.vehicle).model_dump() if d.vehicle else None,
            }
        )
    return items


@router.post("/favorites/{driver_id}")
def add_favorite_driver(
    driver_id: int,
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    drv = db.query(Driver).filter(Driver.id == driver_id).first()
    if not drv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Driver not found.")
    existing = (
        db.query(FavoriteDriver)
        .filter(
            FavoriteDriver.customer_id == current_user.id,
            FavoriteDriver.driver_id == driver_id,
        )
        .first()
    )
    if not existing:
        db.add(FavoriteDriver(customer_id=current_user.id, driver_id=driver_id))
        db.commit()
    return {"driver_id": driver_id, "is_favorite": True}


@router.delete("/favorites/{driver_id}")
def remove_favorite_driver(
    driver_id: int,
    current_user: User = Depends(require_roles(UserRole.customer)),
    db: Session = Depends(get_db),
):
    (
        db.query(FavoriteDriver)
        .filter(
            FavoriteDriver.customer_id == current_user.id,
            FavoriteDriver.driver_id == driver_id,
        )
        .delete()
    )
    db.commit()
    return {"driver_id": driver_id, "is_favorite": False}
