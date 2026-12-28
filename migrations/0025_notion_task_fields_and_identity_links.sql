-- Additional portal-side fields and explicit identity mapping for Notion task coordination.
-- D1 remains authoritative; Notion is a controlled work-management projection.
ALTER TABLE crm_tasks ADD COLUMN start_at TEXT;
ALTER TABLE crm_tasks ADD COLUMN notion_blockers TEXT;
ALTER TABLE crm_tasks ADD COLUMN completion_evidence_url TEXT;

CREATE TABLE IF NOT EXISTS portal_notion_user_links (
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(user_id),
  notion_user_id TEXT NOT NULL,
  notion_user_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (organization_id,user_id),
  UNIQUE (organization_id,notion_user_id)
);

-- Recover jobs claimed by an execution that terminated before recording an outcome.
ALTER TABLE notion_task_sync_outbox ADD COLUMN processing_started_at TEXT;
CREATE INDEX IF NOT EXISTS idx_notion_task_sync_stale_claims
  ON notion_task_sync_outbox(status,processing_started_at);
