from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import (
    ApprovalStatus,
    Driver,
    DriverLocation,
    User,
    UserRole,
    Vehicle,
    VehicleType,
)


DEFAULT_VEHICLE_TYPES = [
    {
        "code": "taxi",
        "name": "Taxi",
        "description": "Comfortable 5-seat air-conditioned car across Taungoo",
        "base_fare": Decimal("4000.00"),
        "per_km_rate": Decimal("1000.00"),
        "capacity": 5,
    },
    {
        "code": "motorcycle",
        "name": "Motorcycle Taxi",
        "description": "Fast & affordable motorbike ride for solo passengers",
        "base_fare": Decimal("1500.00"),
        "per_km_rate": Decimal("500.00"),
        "capacity": 1,
    },
    {
        "code": "three_wheeler",
        "name": "Three-Wheeler",
        "description": "Spacious tuk-tuk / oway ideal for groups & shopping",
        "base_fare": Decimal("2500.00"),
        "per_km_rate": Decimal("700.00"),
        "capacity": 4,
    },
]


def seed_vehicle_types(db: Session) -> dict:
    vt_map = {}
    for vt_data in DEFAULT_VEHICLE_TYPES:
        vt = db.query(VehicleType).filter(VehicleType.code == vt_data["code"]).first()
        if not vt:
            vt = VehicleType(**vt_data)
            db.add(vt)
            db.flush()
        vt_map[vt.code] = vt
    db.commit()
    return vt_map


def seed_initial_data(db: Session, include_demo_users: bool = True) -> None:
    # 1. Always ensure core vehicle types exist (safe for production)
    vt_map = seed_vehicle_types(db)
    if not include_demo_users:
        return

    # 2. Seed default Admin
    admin = db.query(User).filter(User.email == "admin@gotaungoo.com").first()
    if not admin:
        admin = User(
            full_name="GoTaungoo Admin",
            email="admin@gotaungoo.com",
            phone="09111111111",
            password_hash=hash_password("admin123"),
            role=UserRole.admin,
            is_active=True,
        )
        db.add(admin)
        db.flush()

    # 3. Seed demo Customer
    customer = db.query(User).filter(User.email == "customer@gotaungoo.com").first()
    if not customer:
        customer = User(
            full_name="Su Myat Noe",
            email="customer@gotaungoo.com",
            phone="09222222222",
            password_hash=hash_password("customer123"),
            role=UserRole.customer,
            is_active=True,
        )
        db.add(customer)
        db.flush()

    # 4. Seed demo Drivers around Taungoo landmarks
    demo_drivers = [
        {
            "full_name": "U Kyaw Zin",
            "email": "driver1@gotaungoo.com",
            "phone": "09333333331",
            "license": "TGO-TAXI-1001",
            "vt_code": "taxi",
            "plate": "BGO-4K-5521",
            "brand": "Toyota",
            "model": "Probox",
            "color": "White",
            "year": 2018,
            "lat": 18.9438,
            "lng": 96.4345,  # Near Taungoo Clock Tower / Myoma Market
            "approved": ApprovalStatus.approved,
            "online": True,
            "rating": 4.9,
            "trips": 42,
        },
        {
            "full_name": "Ko Min Khant",
            "email": "driver2@gotaungoo.com",
            "phone": "09333333332",
            "license": "TGO-MOTO-2044",
            "vt_code": "motorcycle",
            "plate": "45W-8821",
            "brand": "Honda",
            "model": "Wave 125i",
            "color": "Red",
            "year": 2022,
            "lat": 18.9395,
            "lng": 96.4302,  # Near Taungoo Railway Station
            "approved": ApprovalStatus.approved,
            "online": True,
            "rating": 4.8,
            "trips": 68,
        },
        {
            "full_name": "Ko Thura Aung",
            "email": "driver3@gotaungoo.com",
            "phone": "09333333333",
            "license": "TGO-3W-3012",
            "vt_code": "three_wheeler",
            "plate": "BGO-3W-7710",
            "brand": "Bajaj",
            "model": "RE Compact",
            "color": "Blue",
            "year": 2021,
            "lat": 18.9482,
            "lng": 96.4388,  # Near Shwesandaw Pagoda
            "approved": ApprovalStatus.approved,
            "online": True,
            "rating": 4.7,
            "trips": 31,
        },
        {
            "full_name": "Ko Wai Yan",
            "email": "driver4@gotaungoo.com",
            "phone": "09333333334",
            "license": "TGO-TAXI-1088",
            "vt_code": "taxi",
            "plate": "BGO-7M-9912",
            "brand": "Suzuki",
            "model": "Swift",
            "color": "Silver",
            "year": 2020,
            "lat": 18.9350,
            "lng": 96.4420,  # Near Taungoo University road
            "approved": ApprovalStatus.pending,
            "online": False,
            "rating": 5.0,
            "trips": 0,
        },
    ]

    for d in demo_drivers:
        user = db.query(User).filter(User.email == d["email"]).first()
        if not user:
            user = User(
                full_name=d["full_name"],
                email=d["email"],
                phone=d["phone"],
                password_hash=hash_password("driver123"),
                role=UserRole.driver,
                is_active=True,
            )
            db.add(user)
            db.flush()

            driver = Driver(
                user_id=user.id,
                license_number=d["license"],
                approval_status=d["approved"],
                is_online=d["online"],
                rating_avg=d["rating"],
                total_trips=d["trips"],
                approved_by=admin.id if d["approved"] == ApprovalStatus.approved else None,
                approved_at=datetime.now(timezone.utc) if d["approved"] == ApprovalStatus.approved else None,
            )
            db.add(driver)
            db.flush()

            vehicle = Vehicle(
                driver_id=driver.id,
                vehicle_type_id=vt_map[d["vt_code"]].id,
                plate_number=d["plate"],
                brand=d["brand"],
                model=d["model"],
                color=d["color"],
                year=d["year"],
            )
            db.add(vehicle)

            location = DriverLocation(
                driver_id=driver.id,
                latitude=d["lat"],
                longitude=d["lng"],
            )
            db.add(location)

    db.commit()
