-- GoTaungoo Migration 005: Improved Taungoo Base Fares & Per-km Rates
-- Motorcycle: 1,500 MMK base + 500 MMK/km
-- Three-Wheeler (Oway): 2,500 MMK base + 700 MMK/km
-- Taxi: 4,000 MMK base + 1,000 MMK/km

UPDATE vehicle_types SET base_fare = 1500.00, per_km_rate = 500.00 WHERE code = 'motorcycle';
UPDATE vehicle_types SET base_fare = 2500.00, per_km_rate = 700.00 WHERE code = 'three_wheeler';
UPDATE vehicle_types SET base_fare = 4000.00, per_km_rate = 1000.00 WHERE code = 'taxi';
