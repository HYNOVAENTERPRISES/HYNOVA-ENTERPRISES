-- Shared CRM workflow: retain enquiry activity and prevent duplicate customer conversion.
CREATE TABLE IF NOT EXISTS lead_enquiry_activity (
  activity_id TEXT PRIMARY KEY,
  lead_ref TEXT NOT NULL,
  organization_id TEXT,
  actor_user_id TEXT NOT NULL REFERENCES users(user_id),
  action TEXT NOT NULL CHECK (action IN ('STATUS_CHANGED','CUSTOMER_CREATED','NOTE_ADDED')),
  previous_status TEXT,
  new_status TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lead_enquiry_activity_ref
  ON lead_enquiry_activity(lead_ref, created_at DESC);
CREATE TABLE IF NOT EXISTS lead_enquiry_customer_links (
  lead_ref TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  UNIQUE(organization_id, customer_id)
);
