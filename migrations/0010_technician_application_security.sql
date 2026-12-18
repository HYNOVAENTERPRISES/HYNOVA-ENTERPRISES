-- Technician application security, amendment verification and audit support.
-- Additive only. Apply to Preview only after the matching API implementation is deployed.
-- Do not replay migrations 0001-0009 against an existing database.

CREATE TABLE technician_application_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count >= 0),
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_technician_application_rate_limits_updated
  ON technician_application_rate_limits(updated_at);

CREATE TABLE technician_application_amendment_tokens (
  token_hash TEXT PRIMARY KEY,
  application_ref TEXT NOT NULL,
  email_normalized TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  created_at TEXT NOT NULL,
  FOREIGN KEY (application_ref) REFERENCES technician_applications(application_ref)
);

CREATE INDEX idx_technician_amendment_tokens_expiry
  ON technician_application_amendment_tokens(expires_at);

CREATE TABLE technician_application_audit (
  audit_id TEXT PRIMARY KEY,
  application_ref TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('APPLICANT','ADMIN','SYSTEM')),
  actor_ref TEXT,
  action TEXT NOT NULL,
  change_summary_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (application_ref) REFERENCES technician_applications(application_ref)
);

CREATE INDEX idx_technician_application_audit_ref_created
  ON technician_application_audit(application_ref, created_at DESC);
