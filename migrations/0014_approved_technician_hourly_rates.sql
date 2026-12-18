-- Align already-initialized Preview compensation settings with the CEO-approved hourly bands.
-- The 25% technician-network platform fee remains separate and unchanged.
UPDATE technician_compensation_settings
SET associate_hourly_kes = 450,
    professional_hourly_kes = 650,
    specialist_hourly_kes = 850,
    updated_at = CURRENT_TIMESTAMP,
    updated_by = 'approved-pricing-policy-2026-12-18'
WHERE settings_id = 1;
