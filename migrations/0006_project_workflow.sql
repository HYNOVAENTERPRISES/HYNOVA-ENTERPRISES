-- Additive D1 workflow connecting public enquiries to approved quotes, field work and payout calculation.
CREATE TABLE project_workflows (
  workflow_id TEXT PRIMARY KEY,
  lead_ref TEXT NOT NULL UNIQUE REFERENCES lead_enquiries(lead_ref),
  quote_ref TEXT NOT NULL UNIQUE,
  organization_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT,
  requested_service TEXT NOT NULL,
  customer_request TEXT NOT NULL,
  county TEXT NOT NULL,
  town TEXT NOT NULL,
  project_scope TEXT NOT NULL,
  hardware_subtotal_kes INTEGER NOT NULL CHECK (hardware_subtotal_kes >= 0),
  labour_kes INTEGER NOT NULL CHECK (labour_kes >= 0),
  vat_kes INTEGER NOT NULL CHECK (vat_kes >= 0),
  grand_total_kes INTEGER NOT NULL CHECK (grand_total_kes >= 0),
  status TEXT NOT NULL CHECK (status IN (
    'QUOTE_DRAFT','QUOTE_APPROVED','CUSTOMER_ACCEPTED','TECHNICIAN_ASSIGNED',
    'IN_PROGRESS','AWAITING_CUSTOMER_CONFIRMATION','COMPLETED'
  )),
  quote_token_hash TEXT NOT NULL UNIQUE,
  quote_token_expires_at INTEGER NOT NULL,
  quote_approved_by TEXT,
  quote_approved_at TEXT,
  customer_accepted_at TEXT,
  technician_ref TEXT,
  technician_name TEXT,
  technician_level TEXT CHECK (technician_level IS NULL OR technician_level IN ('ASSOCIATE','PROFESSIONAL','SPECIALIST')),
  hourly_rate_kes INTEGER,
  approved_hours REAL,
  assigned_at TEXT,
  started_at TEXT,
  completion_notes TEXT,
  evidence_json TEXT,
  completion_token_hash TEXT UNIQUE,
  completion_token_expires_at INTEGER,
  customer_confirmed_at TEXT,
  technician_payout_kes INTEGER,
  platform_fee_kes INTEGER,
  payout_status TEXT CHECK (payout_status IS NULL OR payout_status IN ('CALCULATED_PENDING_FINANCE','PAID')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_project_workflows_org_status ON project_workflows(organization_id,status,created_at DESC);
CREATE INDEX idx_project_workflows_technician ON project_workflows(technician_ref,status);

CREATE TABLE project_workflow_events (
  event_id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL REFERENCES project_workflows(workflow_id),
  event_type TEXT NOT NULL,
  actor_user_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_project_workflow_events_workflow ON project_workflow_events(workflow_id,created_at);
