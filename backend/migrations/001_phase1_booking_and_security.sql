-- GoTaungoo Migration 001: Booking cancellation tracking & performance indexes
-- Idempotent migration (safe to run multiple times without modifying existing data)

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancellation_reason VARCHAR(255);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancelled_by VARCHAR(30);

CREATE INDEX IF NOT EXISTS idx_bookings_driver_status ON bookings (driver_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_customer_status ON bookings (customer_id, status);
CREATE INDEX IF NOT EXISTS idx_booking_requests_driver_status ON booking_requests (driver_id, status);
CREATE INDEX IF NOT EXISTS idx_drivers_approval_online ON drivers (approval_status, is_online);
