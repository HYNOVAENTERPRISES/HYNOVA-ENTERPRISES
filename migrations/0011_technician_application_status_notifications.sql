-- Idempotent tracking for applicant-facing technician status emails.
-- Apply to Preview first. Do not replay earlier migrations.
CREATE TABLE technician_application_status_notifications (
  notification_id TEXT PRIMARY KEY,
  application_ref TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('UNDER VERIFICATION', 'APPROVED', 'REJECTED')),
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('pending', 'sent', 'failed', 'pending_configuration')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (application_ref, status),
  FOREIGN KEY (application_ref) REFERENCES technician_applications(application_ref)
);
CREATE INDEX idx_technician_status_notifications_updated
  ON technician_application_status_notifications(delivery_status, updated_at DESC);
