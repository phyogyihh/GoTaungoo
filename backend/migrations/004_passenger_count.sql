-- GoTaungoo Migration 004: Passenger count on bookings & updated vehicle capacities
-- Motorcycle = 1, Three-Wheeler (Oway) = 4, Taxi = 5

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS passenger_count INTEGER NOT NULL DEFAULT 1;

UPDATE vehicle_types SET capacity = 1 WHERE code = 'motorcycle';
UPDATE vehicle_types SET capacity = 4 WHERE code = 'three_wheeler';
UPDATE vehicle_types SET capacity = 5 WHERE code = 'taxi';
