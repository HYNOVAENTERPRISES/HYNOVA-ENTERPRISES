-- Additive commercial controls for HYNOVA quotations. Preview first; never apply to Production without approval.
ALTER TABLE project_workflows ADD COLUMN bom_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE project_workflows ADD COLUMN commercial_risk_flags_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE project_workflows ADD COLUMN quote_version INTEGER NOT NULL DEFAULT 1 CHECK (quote_version >= 1);
ALTER TABLE project_workflows ADD COLUMN direct_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (direct_cost_kes >= 0);
ALTER TABLE project_workflows ADD COLUMN pricing_mode TEXT NOT NULL DEFAULT 'cost_plus' CHECK (pricing_mode IN ('cost_plus','published_fixed'));
ALTER TABLE project_workflows ADD COLUMN recommended_subtotal_kes INTEGER NOT NULL DEFAULT 0 CHECK (recommended_subtotal_kes >= 0);
ALTER TABLE project_workflows ADD COLUMN upfront_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (upfront_cost_kes >= 0);
ALTER TABLE project_workflows ADD COLUMN contribution_kes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE project_workflows ADD COLUMN contribution_margin_bps INTEGER NOT NULL DEFAULT 0;
ALTER TABLE project_workflows ADD COLUMN markup_bps INTEGER NOT NULL DEFAULT 2500 CHECK (markup_bps BETWEEN 0 AND 10000);
ALTER TABLE project_workflows ADD COLUMN deposit_percent INTEGER NOT NULL DEFAULT 70 CHECK (deposit_percent BETWEEN 1 AND 99);
ALTER TABLE project_workflows ADD COLUMN deposit_required_kes INTEGER NOT NULL DEFAULT 0 CHECK (deposit_required_kes >= 0);
ALTER TABLE project_workflows ADD COLUMN balance_due_kes INTEGER NOT NULL DEFAULT 0 CHECK (balance_due_kes >= 0);
ALTER TABLE project_workflows ADD COLUMN bom_valid INTEGER NOT NULL DEFAULT 0 CHECK (bom_valid IN (0,1));
ALTER TABLE project_workflows ADD COLUMN management_approval_required INTEGER NOT NULL DEFAULT 1 CHECK (management_approval_required IN (0,1));
ALTER TABLE project_workflows ADD COLUMN management_approved_by TEXT;
ALTER TABLE project_workflows ADD COLUMN management_approved_at TEXT;
ALTER TABLE project_workflows ADD COLUMN management_approval_reason TEXT;
ALTER TABLE project_workflows ADD COLUMN commercial_assessed_at TEXT;

CREATE INDEX idx_project_workflows_commercial_gate
  ON project_workflows(organization_id, management_approval_required, status);

-- D1-backed product cost catalogue used to validate quotation BOM SKUs and approved costs.
CREATE TABLE hynova_product_cost_catalog (
  organization_id TEXT NOT NULL REFERENCES organizations(organization_id),
  sku TEXT NOT NULL,
  product_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  supplier_base_cost_kes INTEGER NOT NULL CHECK (supplier_base_cost_kes >= 0),
  recommended_retail_kes INTEGER NOT NULL CHECK (recommended_retail_kes >= 0),
  cost_verified_at TEXT NOT NULL,
  stock_status TEXT NOT NULL DEFAULT 'Special Order',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (organization_id, sku)
);
CREATE INDEX idx_hynova_product_cost_catalog_active
  ON hynova_product_cost_catalog(organization_id, is_active, category);

CREATE TABLE hynova_product_cost_catalog_events (
  event_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(organization_id),
  sku TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('UPSERT','DEACTIVATE')),
  actor_user_id TEXT REFERENCES users(user_id),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_hynova_product_cost_catalog_events
  ON hynova_product_cost_catalog_events(organization_id, sku, created_at DESC);

CREATE TABLE project_quote_versions (
  version_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(organization_id),
  workflow_id TEXT NOT NULL REFERENCES project_workflows(workflow_id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  snapshot_json TEXT NOT NULL,
  change_reason TEXT NOT NULL,
  created_by TEXT REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, workflow_id, version_number)
);
CREATE INDEX idx_project_quote_versions_workflow
  ON project_quote_versions(organization_id, workflow_id, version_number DESC);
