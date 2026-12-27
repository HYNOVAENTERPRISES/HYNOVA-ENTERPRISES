-- Accepted quotations activate a single authoritative order and delivery job.
-- Deposits gate procurement; sign-off, warranty and maintenance remain tenant-scoped.
ALTER TABLE orders ADD COLUMN deposit_required_kes INTEGER NOT NULL DEFAULT 0 CHECK (deposit_required_kes >= 0);
ALTER TABLE orders ADD COLUMN deposit_confirmed_at TEXT;

ALTER TABLE jobs ADD COLUMN handover_signed_at TEXT;
ALTER TABLE jobs ADD COLUMN completed_at TEXT;
ALTER TABLE jobs ADD COLUMN warranty_start_at TEXT;
ALTER TABLE jobs ADD COLUMN warranty_end_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_quote_ref_unique ON orders(quote_ref);
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_order_id_unique ON jobs(order_id) WHERE order_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS project_handover_signoffs (
  signoff_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Ready','Signed')),
  signoff_notes TEXT,
  evidence_url TEXT,
  customer_acknowledged INTEGER NOT NULL DEFAULT 0 CHECK(customer_acknowledged IN (0,1)),
  signed_by TEXT REFERENCES users(user_id),
  signed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(organization_id,job_id)
);
CREATE INDEX IF NOT EXISTS idx_project_signoffs_status ON project_handover_signoffs(organization_id,status,updated_at);

CREATE TABLE IF NOT EXISTS project_warranties (
  warranty_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  warranty_provider TEXT NOT NULL,
  warranty_reference TEXT,
  coverage_summary TEXT NOT NULL,
  terms TEXT,
  status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Expired','Voided')),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(organization_id,job_id)
);
CREATE INDEX IF NOT EXISTS idx_project_warranties_due ON project_warranties(organization_id,status,ends_at);

CREATE TABLE IF NOT EXISTS project_maintenance_schedules (
  maintenance_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  scheduled_for TEXT NOT NULL,
  service_type TEXT NOT NULL DEFAULT 'Preventive maintenance',
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK(status IN ('Scheduled','Completed','Cancelled','Overdue')),
  notes TEXT,
  completed_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(organization_id,job_id,scheduled_for)
);
CREATE INDEX IF NOT EXISTS idx_project_maintenance_due ON project_maintenance_schedules(organization_id,status,scheduled_for);
