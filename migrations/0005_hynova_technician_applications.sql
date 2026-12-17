-- HYNOVA Technician Applications: personal data is private operational data, never public profile content.
CREATE TABLE technician_applications (
  application_id TEXT PRIMARY KEY,
  application_ref TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  county TEXT NOT NULL,
  town TEXT NOT NULL,
  specialties_json TEXT NOT NULL,
  application_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING REVIEW'
    CHECK (status IN ('PENDING REVIEW','UNDER VERIFICATION','APPROVED','REJECTED','INACTIVE')),
  reviewed_by TEXT,
  review_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_technician_applications_status_created
  ON technician_applications(status, created_at DESC);
CREATE INDEX idx_technician_applications_email
  ON technician_applications(email);

-- Configurable internal compensation policy and saved project calculations.
CREATE TABLE technician_compensation_settings (
  settings_id INTEGER PRIMARY KEY CHECK (settings_id = 1),
  associate_hourly_kes INTEGER NOT NULL CHECK (associate_hourly_kes >= 0),
  professional_hourly_kes INTEGER NOT NULL CHECK (professional_hourly_kes >= 0),
  specialist_hourly_kes INTEGER NOT NULL CHECK (specialist_hourly_kes >= 0),
  platform_markup_bps INTEGER NOT NULL CHECK (platform_markup_bps BETWEEN 0 AND 10000),
  minimum_platform_fee_kes INTEGER NOT NULL CHECK (minimum_platform_fee_kes >= 0),
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
INSERT INTO technician_compensation_settings
  (settings_id, associate_hourly_kes, professional_hourly_kes, specialist_hourly_kes, platform_markup_bps, minimum_platform_fee_kes, updated_at)
VALUES (1, 450, 650, 850, 2500, 750, CURRENT_TIMESTAMP);

CREATE TABLE technician_project_calculations (
  calculation_id TEXT PRIMARY KEY,
  project_ref TEXT NOT NULL,
  customer_ref TEXT,
  service_category TEXT NOT NULL,
  project_description TEXT NOT NULL,
  technician_name TEXT NOT NULL,
  technician_level TEXT NOT NULL CHECK (technician_level IN ('ASSOCIATE','PROFESSIONAL','SPECIALIST')),
  hourly_rate_kes INTEGER NOT NULL,
  approved_hours REAL NOT NULL,
  additional_approved_hours REAL NOT NULL DEFAULT 0,
  technician_labour_kes INTEGER NOT NULL,
  platform_fee_kes INTEGER NOT NULL,
  transport_kes INTEGER NOT NULL DEFAULT 0,
  materials_kes INTEGER NOT NULL DEFAULT 0,
  equipment_kes INTEGER NOT NULL DEFAULT 0,
  other_expenses_kes INTEGER NOT NULL DEFAULT 0,
  tax_amount_kes INTEGER NOT NULL DEFAULT 0,
  customer_total_kes INTEGER NOT NULL,
  technician_payout_kes INTEGER NOT NULL,
  platform_revenue_kes INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_technician_calculations_project ON technician_project_calculations(project_ref, created_at DESC);

ALTER TABLE technician_project_calculations ADD COLUMN rate_override_reason TEXT;
ALTER TABLE technician_project_calculations ADD COLUMN additional_hours_reason TEXT;
ALTER TABLE technician_project_calculations ADD COLUMN customer_variation_approved INTEGER NOT NULL DEFAULT 0 CHECK (customer_variation_approved IN (0,1));

ALTER TABLE technician_applications ADD COLUMN notification_status TEXT NOT NULL DEFAULT 'pending_configuration'
  CHECK (notification_status IN ('pending_configuration','sent','failed'));
ALTER TABLE technician_applications ADD COLUMN notification_error TEXT;
