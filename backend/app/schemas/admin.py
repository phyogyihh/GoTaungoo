from datetime import datetime
from decimal import Decimal
from typing import Dict, List, Optional
from pydantic import BaseModel

from app.models import ApprovalStatus


class DriverApprovalRequest(BaseModel):
    approval_status: ApprovalStatus


class CustomerStatusUpdateRequest(BaseModel):
    is_active: bool


class CustomerSummaryResponse(BaseModel):
    id: int
    full_name: str
    email: Optional[str] = None
    phone: str
    is_active: bool
    created_at: datetime
    total_bookings: int


class VehicleTypeStat(BaseModel):
    code: str
    name: str
    bookings_count: int
    drivers_count: int


class AdminStatsResponse(BaseModel):
    total_users: int
    total_customers: int
    total_drivers: int
    approved_drivers: int
    pending_drivers: int
    rejected_drivers: int
    online_drivers: int
    total_bookings: int
    pending_bookings: int
    active_bookings: int
    completed_bookings: int
    cancelled_bookings: int
    total_revenue: Decimal
    bookings_by_vehicle_type: List[VehicleTypeStat]
    bookings_by_mode: Dict[str, int]
