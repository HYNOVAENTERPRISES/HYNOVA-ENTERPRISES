-- Additive commercial controls for HYNOVA quotations. Preview first; never apply to Production without approval.
ALTER TABLE project_workflows ADD COLUMN bom_json TEXT NOT NULL DEFAULT '{}';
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
