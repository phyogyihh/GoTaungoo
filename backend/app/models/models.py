from datetime import date, datetime, timezone
from decimal import Decimal
import enum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Enum as SAEnum,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UserRole(str, enum.Enum):
    customer = "customer"
    driver = "driver"
    admin = "admin"


class ApprovalStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class BookingMode(str, enum.Enum):
    manual = "manual"
    smart = "smart"


class BookingStatus(str, enum.Enum):
    pending = "pending"
    accepted = "accepted"
    driver_arrived = "driver_arrived"
    in_progress = "in_progress"
    completed = "completed"
    cancelled = "cancelled"


class BookingRequestStatus(str, enum.Enum):
    pending = "pending"
    accepted = "accepted"
    rejected = "rejected"
    expired = "expired"
    cancelled = "cancelled"


class PaymentMethod(str, enum.Enum):
    cash = "cash"
    kbzpay = "kbzpay"
    wavepay = "wavepay"


class PaymentStatus(str, enum.Enum):
    pending = "pending"
    paid = "paid"
    refunded = "refunded"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=True)
    phone = Column(String(30), unique=True, index=True, nullable=False)
    address = Column(String(255), nullable=True)
    profile_photo_url = Column(String(500), nullable=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(SAEnum(UserRole, name="user_role_enum"), nullable=False, default=UserRole.customer)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    driver_profile = relationship(
        "Driver",
        back_populates="user",
        uselist=False,
        foreign_keys="Driver.user_id",
        cascade="all, delete-orphan",
    )
    customer_bookings = relationship(
        "Booking",
        back_populates="customer",
        foreign_keys="Booking.customer_id",
    )
    reviews_given = relationship(
        "Review",
        back_populates="customer",
        foreign_keys="Review.customer_id",
    )


class VehicleType(Base):
    __tablename__ = "vehicle_types"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True, index=True, nullable=False)
    name = Column(String(100), nullable=False)
    description = Column(String(255), nullable=True)
    base_fare = Column(Numeric(10, 2), nullable=False, default=Decimal("1500.00"))
    per_km_rate = Column(Numeric(10, 2), nullable=False, default=Decimal("500.00"))
    capacity = Column(Integer, nullable=False, default=1)

    vehicles = relationship("Vehicle", back_populates="vehicle_type")
    bookings = relationship("Booking", back_populates="vehicle_type")


class Driver(Base):
    __tablename__ = "drivers"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    license_type = Column(String(50), nullable=True)
    license_number = Column(String(80), nullable=True)
    license_issue_date = Column(Date, nullable=True)
    license_expiry_date = Column(Date, nullable=True)
    license_front_photo_url = Column(String(500), nullable=True)
    license_back_photo_url = Column(String(500), nullable=True)
    approval_status = Column(
        SAEnum(ApprovalStatus, name="approval_status_enum"),
        nullable=False,
        default=ApprovalStatus.pending,
        index=True,
    )
    is_online = Column(Boolean, nullable=False, default=False, index=True)
    rating_avg = Column(Float, nullable=False, default=5.0)
    total_trips = Column(Integer, nullable=False, default=0)
    approved_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="driver_profile", foreign_keys=[user_id])
    approver = relationship("User", foreign_keys=[approved_by])
    vehicle = relationship("Vehicle", back_populates="driver", uselist=False, cascade="all, delete-orphan")
    location = relationship("DriverLocation", back_populates="driver", uselist=False, cascade="all, delete-orphan")
    bookings = relationship("Booking", back_populates="driver", foreign_keys="Booking.driver_id")
    booking_requests = relationship("BookingRequest", back_populates="driver", cascade="all, delete-orphan")
    reviews_received = relationship("Review", back_populates="driver", foreign_keys="Review.driver_id")


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="CASCADE"), unique=True, nullable=False)
    vehicle_type_id = Column(Integer, ForeignKey("vehicle_types.id", ondelete="RESTRICT"), nullable=False, index=True)
    plate_number = Column(String(40), unique=True, nullable=False)
    brand = Column(String(80), nullable=True, default="")
    model = Column(String(80), nullable=False)
    color = Column(String(50), nullable=True, default="")
    year = Column(Integer, nullable=True)
    registration_doc_url = Column(String(500), nullable=True)
    vehicle_photo_url = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    driver = relationship("Driver", back_populates="vehicle")
    vehicle_type = relationship("VehicleType", back_populates="vehicles")


class DriverLocation(Base):
    __tablename__ = "driver_locations"

    id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="CASCADE"), unique=True, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    heading = Column(Float, nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    driver = relationship("Driver", back_populates="location")


class Booking(Base):
    __tablename__ = "bookings"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="SET NULL"), nullable=True, index=True)
    vehicle_type_id = Column(Integer, ForeignKey("vehicle_types.id", ondelete="RESTRICT"), nullable=False, index=True)
    booking_mode = Column(SAEnum(BookingMode, name="booking_mode_enum"), nullable=False)

    pickup_address = Column(String(255), nullable=False)
    pickup_lat = Column(Float, nullable=False)
    pickup_lng = Column(Float, nullable=False)
    destination_address = Column(String(255), nullable=False)
    destination_lat = Column(Float, nullable=False)
    destination_lng = Column(Float, nullable=False)

    distance_km = Column(Float, nullable=False, default=0.0)
    passenger_count = Column(Integer, nullable=False, default=1)
    estimated_fare = Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    final_fare = Column(Numeric(10, 2), nullable=True)

    status = Column(
        SAEnum(BookingStatus, name="booking_status_enum"),
        nullable=False,
        default=BookingStatus.pending,
        index=True,
    )
    pending_confirmation_status = Column(String(32), nullable=True)
    require_customer_confirmation = Column(Boolean, nullable=False, default=True)
    notes = Column(Text, nullable=True)
    share_token = Column(String(64), unique=True, index=True, nullable=True)
    scheduled_at = Column(DateTime(timezone=True), nullable=True, index=True)
    reminder_near_sent = Column(Boolean, nullable=False, default=False)
    reminder_due_sent = Column(Boolean, nullable=False, default=False)
    cancellation_reason = Column(String(255), nullable=True)
    cancelled_by = Column(String(30), nullable=True)

    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
    accepted_at = Column(DateTime(timezone=True), nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)

    customer = relationship("User", back_populates="customer_bookings", foreign_keys=[customer_id])
    driver = relationship("Driver", back_populates="bookings", foreign_keys=[driver_id])
    vehicle_type = relationship("VehicleType", back_populates="bookings")
    booking_requests = relationship("BookingRequest", back_populates="booking", cascade="all, delete-orphan")
    payment = relationship("Payment", back_populates="booking", uselist=False, cascade="all, delete-orphan")
    review = relationship("Review", back_populates="booking", uselist=False, cascade="all, delete-orphan")


class BookingRequest(Base):
    __tablename__ = "booking_requests"
    __table_args__ = (
        UniqueConstraint("booking_id", "driver_id", name="uq_booking_request_booking_driver"),
    )

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("bookings.id", ondelete="CASCADE"), nullable=False, index=True)
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(
        SAEnum(BookingRequestStatus, name="booking_request_status_enum"),
        nullable=False,
        default=BookingRequestStatus.pending,
        index=True,
    )
    distance_to_pickup_km = Column(Float, nullable=True)
    priority_rank = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    responded_at = Column(DateTime(timezone=True), nullable=True)

    booking = relationship("Booking", back_populates="booking_requests")
    driver = relationship("Driver", back_populates="booking_requests")


class Payment(Base):
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("bookings.id", ondelete="CASCADE"), unique=True, nullable=False)
    amount = Column(Numeric(10, 2), nullable=False)
    payment_method = Column(
        SAEnum(PaymentMethod, name="payment_method_enum"),
        nullable=False,
        default=PaymentMethod.cash,
    )
    status = Column(
        SAEnum(PaymentStatus, name="payment_status_enum"),
        nullable=False,
        default=PaymentStatus.pending,
    )
    paid_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    booking = relationship("Booking", back_populates="payment")


class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (
        CheckConstraint("rating >= 1 AND rating <= 5", name="ck_review_rating_range"),
    )

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("bookings.id", ondelete="CASCADE"), unique=True, nullable=False)
    customer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="CASCADE"), nullable=False)
    rating = Column(Integer, nullable=False)
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    booking = relationship("Booking", back_populates="review")
    customer = relationship("User", back_populates="reviews_given", foreign_keys=[customer_id])
    driver = relationship("Driver", back_populates="reviews_received", foreign_keys=[driver_id])


class FavoriteDriver(Base):
    __tablename__ = "favorite_drivers"
    __table_args__ = (
        UniqueConstraint("customer_id", "driver_id", name="uq_favorite_customer_driver"),
    )

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    driver_id = Column(Integer, ForeignKey("drivers.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    customer = relationship("User", foreign_keys=[customer_id])
    driver = relationship("Driver", foreign_keys=[driver_id])


class SafetyAlert(Base):
    __tablename__ = "safety_alerts"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("bookings.id", ondelete="CASCADE"), nullable=False, index=True)
    reported_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reported_by_role = Column(String(30), nullable=False, default="system")
    alert_type = Column(String(40), nullable=False, default="manual_sos")
    severity = Column(String(20), nullable=False, default="critical")
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    g_force = Column(Float, nullable=True)
    tilt_deg = Column(Float, nullable=True)
    message = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="active", index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    resolved_by_admin_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    booking = relationship("Booking", foreign_keys=[booking_id])
    reporter = relationship("User", foreign_keys=[reported_by_user_id])
