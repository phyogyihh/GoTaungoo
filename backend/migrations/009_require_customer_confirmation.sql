-- Migration 009: Allow customer to choose Dual Confirmation vs Driver Direct status updates
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS require_customer_confirmation BOOLEAN NOT NULL DEFAULT TRUE;
