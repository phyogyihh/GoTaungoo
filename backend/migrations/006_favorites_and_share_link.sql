-- GoTaungoo Migration 006: Trusted Favorite Drivers & Public Live Trip Share Token

CREATE TABLE IF NOT EXISTS favorite_drivers (
    id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_favorite_customer_driver UNIQUE (customer_id, driver_id)
);

CREATE INDEX IF NOT EXISTS idx_favorite_drivers_customer ON favorite_drivers (customer_id);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS share_token VARCHAR(64);
UPDATE bookings SET share_token = md5(id::text || '-' || random()::text || '-' || clock_timestamp()::text) WHERE share_token IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_share_token ON bookings (share_token);
