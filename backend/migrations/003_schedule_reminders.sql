-- GoTaungoo Migration 003: Scheduled booking reminder flags
-- Idempotent migration (preserves all existing data)

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminder_near_sent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminder_due_sent BOOLEAN NOT NULL DEFAULT FALSE;
