-- Migration 008: Live Accident Detection & Emergency SOS Safety Alerts
CREATE TABLE IF NOT EXISTS safety_alerts (
    id SERIAL PRIMARY KEY,
    booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    reported_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
    reported_by_role VARCHAR(30) NOT NULL DEFAULT 'system',
    alert_type VARCHAR(40) NOT NULL DEFAULT 'manual_sos',
    severity VARCHAR(20) NOT NULL DEFAULT 'critical',
    latitude DOUBLE PRECISION NULL,
    longitude DOUBLE PRECISION NULL,
    g_force DOUBLE PRECISION NULL,
    tilt_deg DOUBLE PRECISION NULL,
    message TEXT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ NULL,
    resolved_by_admin_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_safety_alerts_booking_id ON safety_alerts(booking_id);
CREATE INDEX IF NOT EXISTS ix_safety_alerts_status ON safety_alerts(status);
