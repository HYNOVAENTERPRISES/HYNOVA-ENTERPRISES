-- Preview-first site survey record and quote/package linkage.
-- Additive only; existing quote history and workflow rows are retained.
ALTER TABLE project_workflows ADD COLUMN selected_package_code TEXT;

CREATE TABLE IF NOT EXISTS lead_site_surveys (
  survey_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  lead_ref TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SCHEDULED','COMPLETED','NEEDS_FOLLOW_UP','CANCELLED')),
  scheduled_for TEXT,
  surveyed_at TEXT,
  site_address TEXT NOT NULL,
  property_type TEXT,
  site_description TEXT,
  measurements_json TEXT NOT NULL DEFAULT '{}',
  site_conditions_json TEXT NOT NULL DEFAULT '{}',
  compatibility_findings_json TEXT NOT NULL DEFAULT '[]',
  materials_to_confirm_json TEXT NOT NULL DEFAULT '[]',
  technical_risks_json TEXT NOT NULL DEFAULT '[]',
  unresolved_questions_json TEXT NOT NULL DEFAULT '[]',
  evidence_json TEXT NOT NULL DEFAULT '[]',
  surveyor_user_id TEXT REFERENCES users(user_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, survey_id)
);
CREATE INDEX IF NOT EXISTS idx_lead_site_surveys_latest
  ON lead_site_surveys(organization_id, lead_ref, status, surveyed_at DESC);

CREATE TABLE IF NOT EXISTS lead_site_survey_events (
  event_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  survey_id TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(user_id),
  event_type TEXT NOT NULL CHECK (event_type IN ('SCHEDULED','COMPLETED','NEEDS_FOLLOW_UP','CANCELLED')),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, survey_id)
    REFERENCES lead_site_surveys(organization_id, survey_id)
);
CREATE INDEX IF NOT EXISTS idx_lead_site_survey_events
  ON lead_site_survey_events(organization_id, survey_id, created_at DESC);
