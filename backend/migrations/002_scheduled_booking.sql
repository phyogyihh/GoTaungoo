-- GoTaungoo Migration 002: Scheduled Booking Date & Time
-- Idempotent migration (preserves all existing data)

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_bookings_scheduled_at ON bookings (scheduled_at);
