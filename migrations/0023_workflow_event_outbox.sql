-- Durable workflow event delivery for staff notifications and Notion project sync.
-- The portal remains authoritative; this outbox records delivery attempts only.
CREATE TABLE IF NOT EXISTS workflow_event_outbox (
  event_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK(entity_type IN ('lead','technician_application','quote','job','project')),
  entity_id TEXT NOT NULL,
  previous_stage TEXT,
  new_stage TEXT NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES users(user_id),
  event_payload_json TEXT NOT NULL DEFAULT '{}',
  email_status TEXT NOT NULL DEFAULT 'pending' CHECK(email_status IN ('pending','sent','skipped','failed')),
  notion_status TEXT NOT NULL DEFAULT 'pending' CHECK(notion_status IN ('pending','synced','skipped','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  processed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_workflow_event_outbox_pending
  ON workflow_event_outbox(organization_id,email_status,notion_status,created_at);
CREATE INDEX IF NOT EXISTS idx_workflow_event_outbox_entity
  ON workflow_event_outbox(organization_id,entity_type,entity_id,created_at DESC);

CREATE TABLE IF NOT EXISTS notion_project_links (
  organization_id TEXT NOT NULL,
  portal_project_id TEXT NOT NULL,
  notion_page_id TEXT NOT NULL,
  notion_url TEXT,
  last_synced_at TEXT,
  last_sync_status TEXT NOT NULL DEFAULT 'synced' CHECK(last_sync_status IN ('synced','failed')),
  last_sync_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(organization_id,portal_project_id),
  UNIQUE(notion_page_id)
);
