-- Migration 007: Dual-confirmation handshake for driver trip status progression
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS pending_confirmation_status VARCHAR(32) NULL;
