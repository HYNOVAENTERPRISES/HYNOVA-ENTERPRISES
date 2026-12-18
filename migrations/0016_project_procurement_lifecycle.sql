-- HYNOVA project procurement and material accountability foundation.
-- Preview first. This migration is additive and does not authorize purchasing or payments.
-- Every procurement request requires separate TECHNICAL, COMMERCIAL and FUNDING approvals.
-- Customer deposit verification is evidence for funding review, never an automatic PO approval.

-- Composite parent keys required by tenant-scoped foreign keys below.
CREATE UNIQUE INDEX IF NOT EXISTS idx_workflows_org_workflow
  ON project_workflows(organization_id, workflow_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_quote_versions_org_version
  ON project_quote_versions(organization_id, version_id);

CREATE TABLE IF NOT EXISTS project_procurement_requests (
  procurement_request_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  workflow_id TEXT NOT NULL REFERENCES project_workflows(workflow_id) ON DELETE CASCADE,
  quote_version_id TEXT NOT NULL REFERENCES project_quote_versions(version_id),
  request_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED','CANCELLED','ORDERED','PARTIALLY_RECEIVED','RECEIVED')),
  requested_by TEXT REFERENCES users(user_id),
  requested_at TEXT NOT NULL,
  required_by TEXT,
  delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('DIRECT_TO_SITE','TECHNICIAN_COLLECTION','CONSOLIDATE_THEN_DISPATCH')),
  delivery_address TEXT,
  estimated_upfront_cost_kes INTEGER NOT NULL CHECK (estimated_upfront_cost_kes >= 0),
  verified_customer_deposit_kes INTEGER NOT NULL DEFAULT 0 CHECK (verified_customer_deposit_kes >= 0),
  funding_evidence_ref TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, request_ref),
  UNIQUE (organization_id, procurement_request_id),
  FOREIGN KEY (organization_id, workflow_id) REFERENCES project_workflows(organization_id, workflow_id),
  FOREIGN KEY (organization_id, quote_version_id) REFERENCES project_quote_versions(organization_id, version_id)
);
CREATE INDEX IF NOT EXISTS idx_procurement_requests_workflow
  ON project_procurement_requests(organization_id, workflow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_procurement_requests_status
  ON project_procurement_requests(organization_id, status, required_by);

-- Three independent approval records are required. No deposit event creates these records.
CREATE TABLE IF NOT EXISTS project_procurement_approvals (
  approval_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  procurement_request_id TEXT NOT NULL,
  approval_type TEXT NOT NULL CHECK (approval_type IN ('TECHNICAL','COMMERCIAL','FUNDING')),
  decision TEXT NOT NULL CHECK (decision IN ('PENDING','APPROVED','REJECTED','CHANGES_REQUESTED')),
  reason TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  decided_by TEXT REFERENCES users(user_id),
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, procurement_request_id, approval_type),
  FOREIGN KEY (organization_id, procurement_request_id)
    REFERENCES project_procurement_requests(organization_id, procurement_request_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_procurement_approvals_gate
  ON project_procurement_approvals(organization_id, procurement_request_id, decision);

CREATE TABLE IF NOT EXISTS project_purchase_orders (
  purchase_order_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  procurement_request_id TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  po_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_APPROVAL','APPROVED','SENT','ACKNOWLEDGED','PARTIALLY_FULFILLED','FULFILLED','CANCELLED')),
  currency TEXT NOT NULL DEFAULT 'KES' CHECK (currency = 'KES'),
  subtotal_kes INTEGER NOT NULL CHECK (subtotal_kes >= 0),
  vat_kes INTEGER NOT NULL DEFAULT 0 CHECK (vat_kes >= 0),
  total_kes INTEGER NOT NULL CHECK (total_kes >= 0),
  supplier_reference TEXT,
  expected_delivery_at TEXT,
  approved_by TEXT REFERENCES users(user_id),
  approved_at TEXT,
  sent_at TEXT,
  created_by TEXT REFERENCES users(user_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, po_number),
  UNIQUE (organization_id, purchase_order_id),
  FOREIGN KEY (organization_id, procurement_request_id)
    REFERENCES project_procurement_requests(organization_id, procurement_request_id),
  FOREIGN KEY (organization_id, supplier_id)
    REFERENCES hynova_suppliers(organization_id, supplier_id)
);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_request
  ON project_purchase_orders(organization_id, procurement_request_id, status);

CREATE TABLE IF NOT EXISTS project_purchase_order_lines (
  po_line_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  purchase_order_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  description TEXT NOT NULL,
  quantity_ordered REAL NOT NULL CHECK (quantity_ordered > 0),
  unit_of_measure TEXT NOT NULL,
  unit_cost_kes INTEGER NOT NULL CHECK (unit_cost_kes >= 0),
  line_total_kes INTEGER NOT NULL CHECK (line_total_kes >= 0),
  quote_bom_line_id TEXT REFERENCES project_quote_bom_lines(bom_line_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, purchase_order_id)
    REFERENCES project_purchase_orders(organization_id, purchase_order_id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, sku)
    REFERENCES hynova_product_catalogue(organization_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_po_lines_order ON project_purchase_order_lines(organization_id, purchase_order_id);

CREATE TABLE IF NOT EXISTS project_goods_receipts (
  goods_receipt_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  purchase_order_id TEXT NOT NULL,
  receipt_ref TEXT NOT NULL,
  received_by TEXT REFERENCES users(user_id),
  received_at TEXT NOT NULL,
  delivery_note_ref TEXT,
  inspection_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (inspection_status IN ('PENDING','PASSED','DISCREPANCY','REJECTED')),
  discrepancy_notes TEXT,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, receipt_ref),
  FOREIGN KEY (organization_id, purchase_order_id)
    REFERENCES project_purchase_orders(organization_id, purchase_order_id)
);
CREATE INDEX IF NOT EXISTS idx_goods_receipts_po ON project_goods_receipts(organization_id, purchase_order_id, received_at DESC);

-- Required parent key for the tenant-scoped goods receipt line foreign key.
CREATE UNIQUE INDEX IF NOT EXISTS idx_goods_receipts_org_receipt
  ON project_goods_receipts(organization_id, goods_receipt_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_po_lines_org_line
  ON project_purchase_order_lines(organization_id, po_line_id);

CREATE TABLE IF NOT EXISTS project_goods_receipt_lines (
  receipt_line_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  goods_receipt_id TEXT NOT NULL,
  po_line_id TEXT NOT NULL,
  quantity_received REAL NOT NULL CHECK (quantity_received >= 0),
  quantity_accepted REAL NOT NULL CHECK (quantity_accepted >= 0),
  quantity_rejected REAL NOT NULL DEFAULT 0 CHECK (quantity_rejected >= 0),
  specification_match INTEGER NOT NULL CHECK (specification_match IN (0,1)),
  condition_notes TEXT,
  FOREIGN KEY (organization_id, goods_receipt_id)
    REFERENCES project_goods_receipts(organization_id, goods_receipt_id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, po_line_id)
    REFERENCES project_purchase_order_lines(organization_id, po_line_id),
  CHECK (quantity_received = quantity_accepted + quantity_rejected),
  CHECK (quantity_accepted = 0 OR specification_match = 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_receipt_lines_org_line
  ON project_goods_receipt_lines(organization_id, receipt_line_id);
CREATE INDEX IF NOT EXISTS idx_receipt_lines_receipt ON project_goods_receipt_lines(organization_id, goods_receipt_id);

CREATE TABLE IF NOT EXISTS project_material_dispatches (
  dispatch_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  dispatch_ref TEXT NOT NULL,
  dispatch_method TEXT NOT NULL CHECK (dispatch_method IN ('DIRECT_TO_SITE','TECHNICIAN_COLLECTION','CONSOLIDATE_THEN_DISPATCH')),
  status TEXT NOT NULL DEFAULT 'PREPARING' CHECK (status IN ('PREPARING','READY','DISPATCHED','RECEIVED','EXCEPTION','CANCELLED')),
  destination TEXT NOT NULL,
  dispatched_by TEXT REFERENCES users(user_id),
  received_by_technician_id TEXT,
  dispatched_at TEXT,
  received_at TEXT,
  proof_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, dispatch_ref),
  UNIQUE (organization_id, dispatch_id),
  FOREIGN KEY (organization_id, workflow_id) REFERENCES project_workflows(organization_id, workflow_id)
);
CREATE INDEX IF NOT EXISTS idx_material_dispatch_workflow ON project_material_dispatches(organization_id, workflow_id, created_at DESC);

CREATE TABLE IF NOT EXISTS project_material_dispatch_lines (
  dispatch_line_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  dispatch_id TEXT NOT NULL,
  receipt_line_id TEXT NOT NULL,
  quantity_dispatched REAL NOT NULL CHECK (quantity_dispatched > 0),
  quantity_received REAL NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
  condition_on_dispatch TEXT,
  condition_on_receipt TEXT,
  FOREIGN KEY (organization_id, dispatch_id)
    REFERENCES project_material_dispatches(organization_id, dispatch_id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, receipt_line_id)
    REFERENCES project_goods_receipt_lines(organization_id, receipt_line_id),
  CHECK (quantity_received <= quantity_dispatched)
);
CREATE INDEX IF NOT EXISTS idx_dispatch_lines_dispatch ON project_material_dispatch_lines(organization_id, dispatch_id);

CREATE TABLE IF NOT EXISTS project_technician_material_requests (
  material_request_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  technician_id TEXT NOT NULL,
  request_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','ISSUED','RETURNED','CLOSED')),
  reason TEXT NOT NULL,
  requested_items_json TEXT NOT NULL,
  estimated_additional_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (estimated_additional_cost_kes >= 0),
  approved_by TEXT REFERENCES users(user_id),
  approved_at TEXT,
  issued_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, request_ref),
  FOREIGN KEY (organization_id, workflow_id) REFERENCES project_workflows(organization_id, workflow_id)
);
CREATE INDEX IF NOT EXISTS idx_technician_material_requests
  ON project_technician_material_requests(organization_id, workflow_id, status);

-- Append-only material movements provide traceability across receiving, dispatch, use and returns.
CREATE TABLE IF NOT EXISTS project_material_movements (
  movement_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('RECEIVED','REJECTED','DISPATCHED','TECHNICIAN_RECEIVED','CONSUMED','RETURNED','WRITTEN_OFF','ADJUSTED')),
  quantity REAL NOT NULL CHECK (quantity > 0),
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  actor_user_id TEXT REFERENCES users(user_id),
  technician_id TEXT,
  notes TEXT,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, workflow_id) REFERENCES project_workflows(organization_id, workflow_id),
  FOREIGN KEY (organization_id, sku) REFERENCES hynova_product_catalogue(organization_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_material_movements_project
  ON project_material_movements(organization_id, workflow_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_material_movements_sku
  ON project_material_movements(organization_id, sku, occurred_at DESC);

CREATE TABLE IF NOT EXISTS project_cost_reconciliations (
  reconciliation_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  quote_version_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','READY_FOR_REVIEW','APPROVED','REOPENED')),
  actual_material_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (actual_material_cost_kes >= 0),
  actual_labour_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (actual_labour_cost_kes >= 0),
  actual_logistics_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (actual_logistics_cost_kes >= 0),
  actual_other_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (actual_other_cost_kes >= 0),
  actual_total_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (actual_total_cost_kes >= 0),
  customer_payments_verified_kes INTEGER NOT NULL DEFAULT 0 CHECK (customer_payments_verified_kes >= 0),
  supplier_obligations_kes INTEGER NOT NULL DEFAULT 0 CHECK (supplier_obligations_kes >= 0),
  final_contribution_kes INTEGER NOT NULL DEFAULT 0,
  variance_json TEXT NOT NULL DEFAULT '{}',
  prepared_by TEXT REFERENCES users(user_id),
  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,
  review_notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, workflow_id, quote_version_id),
  FOREIGN KEY (organization_id, workflow_id) REFERENCES project_workflows(organization_id, workflow_id),
  FOREIGN KEY (organization_id, quote_version_id) REFERENCES project_quote_versions(organization_id, version_id)
);
CREATE INDEX IF NOT EXISTS idx_cost_reconciliation_status
  ON project_cost_reconciliations(organization_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS project_supplier_obligations (
  obligation_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  purchase_order_id TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  amount_due_kes INTEGER NOT NULL CHECK (amount_due_kes >= 0),
  amount_paid_kes INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid_kes >= 0),
  due_at TEXT,
  status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID','PART_PAID','PAID','DISPUTED','ON_HOLD')),
  payment_reference TEXT,
  verified_by TEXT REFERENCES users(user_id),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, purchase_order_id)
    REFERENCES project_purchase_orders(organization_id, purchase_order_id),
  FOREIGN KEY (organization_id, supplier_id)
    REFERENCES hynova_suppliers(organization_id, supplier_id),
  CHECK (amount_paid_kes <= amount_due_kes)
);
CREATE INDEX IF NOT EXISTS idx_supplier_obligations_status
  ON project_supplier_obligations(organization_id, status, due_at);
