-- Supplier discovery is separate from supplier approval. This table records candidates only.
-- An active hynova_suppliers row is created only after an authorized management decision.
CREATE TABLE IF NOT EXISTS hynova_supplier_candidates (
  candidate_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  supplier_name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('DIRECTORY','CUSTOMER_REFERRAL','RESEARCH','OTHER')),
  evidence_reference TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'DISCOVERED' CHECK (status IN ('DISCOVERED','APPROVED','REJECTED')),
  discovered_by TEXT REFERENCES users(user_id),
  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,
  linked_supplier_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, candidate_id),
  UNIQUE (organization_id, supplier_name),
  FOREIGN KEY (organization_id, linked_supplier_id)
    REFERENCES hynova_suppliers(organization_id, supplier_id)
);
CREATE INDEX IF NOT EXISTS idx_hynova_supplier_candidates_status
  ON hynova_supplier_candidates(organization_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS hynova_supplier_candidate_events (
  event_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  candidate_id TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(user_id),
  action TEXT NOT NULL CHECK (action IN ('DISCOVERED','APPROVED','REJECTED')),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, candidate_id)
    REFERENCES hynova_supplier_candidates(organization_id, candidate_id)
);
CREATE INDEX IF NOT EXISTS idx_hynova_supplier_candidate_events
  ON hynova_supplier_candidate_events(organization_id, candidate_id, created_at DESC);
