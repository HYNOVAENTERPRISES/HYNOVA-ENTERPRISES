-- Reliable portal <-> Notion task and project lifecycle coordination.
-- Portal records remain authoritative; this migration stores mappings and delivery attempts only.
CREATE TABLE IF NOT EXISTS portal_order_project_links (
  organization_id TEXT NOT NULL,
  order_id TEXT NOT NULL REFERENCES orders(order_id),
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, order_id),
  UNIQUE (organization_id, job_id)
);

CREATE TABLE IF NOT EXISTS notion_task_links (
  organization_id TEXT NOT NULL,
  portal_task_id TEXT NOT NULL REFERENCES crm_tasks(task_id),
  notion_page_id TEXT NOT NULL,
  notion_url TEXT,
  last_synced_at TEXT,
  last_sync_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (last_sync_status IN ('pending','synced','failed')),
  last_sync_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, portal_task_id),
  UNIQUE (notion_page_id)
);

CREATE TABLE IF NOT EXISTS notion_task_sync_outbox (
  sync_event_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  portal_task_id TEXT NOT NULL REFERENCES crm_tasks(task_id) ON DELETE CASCADE,
  notion_page_id TEXT,
  operation TEXT NOT NULL CHECK (operation IN ('create','update','archive')),
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','synced','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  last_error TEXT,
  created_at TEXT NOT NULL,
  processed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notion_task_sync_due
  ON notion_task_sync_outbox(status,next_attempt_at,created_at);
CREATE INDEX IF NOT EXISTS idx_notion_task_sync_org_status_due
  ON notion_task_sync_outbox(organization_id,status,next_attempt_at,created_at);

CREATE TABLE IF NOT EXISTS project_lifecycle_events (
  lifecycle_event_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(job_id),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'PROJECT_ACTIVATED','DEPOSIT_CONFIRMED','PROCUREMENT_STARTED',
    'INSTALLATION_STARTED','TESTING_STARTED','HANDOVER_READY',
    'HANDOVER_SIGNED','PROJECT_COMPLETED','WARRANTY_STARTED',
    'MAINTENANCE_DUE','CUSTOMER_FOLLOWUP_DUE','RETENTION_FOLLOWUP'
  )),
  source_ref TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  UNIQUE (organization_id,event_type,source_ref)
);
CREATE INDEX IF NOT EXISTS idx_project_lifecycle_job
  ON project_lifecycle_events(organization_id,job_id,created_at);

-- Per-channel receipts make retries idempotent: successful side effects are never repeated.
CREATE TABLE IF NOT EXISTS workflow_delivery_receipts (
  event_id TEXT NOT NULL REFERENCES workflow_event_outbox(event_id),
  channel TEXT NOT NULL CHECK(channel IN ('internal_in_app','internal_email','external_email','notion_project')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','sent','synced','skipped','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(event_id,channel)
);
CREATE INDEX IF NOT EXISTS idx_workflow_delivery_receipts_status
  ON workflow_delivery_receipts(status,updated_at);
