-- HYTECH applications: personal data is private operational data, never public profile content.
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
