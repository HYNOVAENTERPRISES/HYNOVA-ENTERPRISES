-- HYNOVA quotation data foundation: distinct product identity, supplier costs,
-- version-scoped BOM, approval ledger, cost summary and reusable package catalogue.
-- Additive Preview-first migration. Does not alter legacy quotes or existing workflow rows.

CREATE TABLE IF NOT EXISTS hynova_product_catalogue (
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit_of_measure TEXT NOT NULL,
  description TEXT,
  published_price_ex_vat_kes INTEGER CHECK (published_price_ex_vat_kes IS NULL OR published_price_ex_vat_kes >= 0),
  published_vat_kes INTEGER CHECK (published_vat_kes IS NULL OR published_vat_kes >= 0),
  published_price_incl_vat_kes INTEGER CHECK (published_price_incl_vat_kes IS NULL OR published_price_incl_vat_kes >= 0),
  published_price_source TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_hynova_product_catalogue_active
  ON hynova_product_catalogue(organization_id, is_active, category);

CREATE TABLE IF NOT EXISTS hynova_suppliers (
  supplier_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  supplier_name TEXT NOT NULL,
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  location TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, supplier_name),
  UNIQUE (organization_id, supplier_id)
);
CREATE INDEX IF NOT EXISTS idx_hynova_suppliers_active
  ON hynova_suppliers(organization_id, is_active, supplier_name);

-- Supplier-specific acquisition costs are separate from published customer prices.
-- Each row is a dated supplier cost observation, not a product identity record.
CREATE TABLE IF NOT EXISTS hynova_supplier_product_cost_history (
  supplier_cost_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  unit_cost_kes INTEGER NOT NULL CHECK (unit_cost_kes >= 0),
  currency TEXT NOT NULL DEFAULT 'KES' CHECK (currency = 'KES'),
  cost_source TEXT NOT NULL CHECK (cost_source IN (
    'SUPPLIER_QUOTE','SUPPLIER_INVOICE','PURCHASE_ORDER','MANUAL_VERIFIED','OTHER'
  )),
  source_reference TEXT,
  verified_at TEXT NOT NULL,
  valid_until TEXT,
  recorded_by TEXT REFERENCES users(user_id),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id, sku)
    REFERENCES hynova_product_catalogue(organization_id, sku),
  FOREIGN KEY (organization_id, supplier_id)
    REFERENCES hynova_suppliers(organization_id, supplier_id)
);
CREATE INDEX IF NOT EXISTS idx_supplier_cost_history_latest
  ON hynova_supplier_product_cost_history(organization_id, sku, supplier_id, verified_at DESC);
CREATE INDEX IF NOT EXISTS idx_supplier_cost_history_verified
  ON hynova_supplier_product_cost_history(organization_id, verified_at DESC);

-- A BOM is immutable per quotation version. Costs are snapshotted so later supplier
-- price changes cannot silently rewrite a previously prepared customer quotation.
CREATE TABLE IF NOT EXISTS project_quote_bom_lines (
  bom_line_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  workflow_id TEXT NOT NULL REFERENCES project_workflows(workflow_id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES project_quote_versions(version_id) ON DELETE CASCADE,
  line_number INTEGER NOT NULL CHECK (line_number > 0),
  line_type TEXT NOT NULL CHECK (line_type IN (
    'PRODUCT','INSTALLATION_MATERIAL','LABOUR','LOGISTICS','QUALITY_ASSURANCE','WARRANTY','OTHER'
  )),
  sku TEXT,
  supplier_id TEXT,
  supplier_cost_id TEXT REFERENCES hynova_supplier_product_cost_history(supplier_cost_id),
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_of_measure TEXT NOT NULL,
  unit_cost_kes INTEGER NOT NULL CHECK (unit_cost_kes >= 0),
  extended_cost_kes INTEGER NOT NULL CHECK (extended_cost_kes >= 0),
  customer_visible INTEGER NOT NULL DEFAULT 1 CHECK (customer_visible IN (0,1)),
  is_required INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0,1)),
  cost_verified_at TEXT,
  cost_source TEXT,
  technical_notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (line_type <> 'PRODUCT' OR sku IS NOT NULL),
  UNIQUE (version_id, line_number),
  FOREIGN KEY (organization_id, sku)
    REFERENCES hynova_product_catalogue(organization_id, sku),
  FOREIGN KEY (organization_id, supplier_id)
    REFERENCES hynova_suppliers(organization_id, supplier_id)
);
CREATE INDEX IF NOT EXISTS idx_quote_bom_version
  ON project_quote_bom_lines(organization_id, workflow_id, version_id, line_number);
CREATE INDEX IF NOT EXISTS idx_quote_bom_sku
  ON project_quote_bom_lines(organization_id, sku);

-- Structured internal costing snapshot for each version; never customer-facing.
CREATE TABLE IF NOT EXISTS project_quote_cost_summaries (
  cost_summary_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  workflow_id TEXT NOT NULL REFERENCES project_workflows(workflow_id) ON DELETE CASCADE,
  version_id TEXT NOT NULL UNIQUE REFERENCES project_quote_versions(version_id) ON DELETE CASCADE,
  equipment_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (equipment_cost_kes >= 0),
  installation_materials_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (installation_materials_cost_kes >= 0),
  technician_labour_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (technician_labour_cost_kes >= 0),
  specialist_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (specialist_cost_kes >= 0),
  logistics_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (logistics_cost_kes >= 0),
  quality_assurance_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (quality_assurance_cost_kes >= 0),
  warranty_provision_kes INTEGER NOT NULL DEFAULT 0 CHECK (warranty_provision_kes >= 0),
  third_party_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (third_party_cost_kes >= 0),
  other_direct_cost_kes INTEGER NOT NULL DEFAULT 0 CHECK (other_direct_cost_kes >= 0),
  direct_cost_total_kes INTEGER NOT NULL DEFAULT 0 CHECK (direct_cost_total_kes >= 0),
  upfront_expenditure_kes INTEGER NOT NULL DEFAULT 0 CHECK (upfront_expenditure_kes >= 0),
  markup_bps INTEGER NOT NULL DEFAULT 2500 CHECK (markup_bps BETWEEN 0 AND 10000),
  subtotal_ex_vat_kes INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_ex_vat_kes >= 0),
  vat_rate_bps INTEGER NOT NULL DEFAULT 1600 CHECK (vat_rate_bps BETWEEN 0 AND 10000),
  vat_kes INTEGER NOT NULL DEFAULT 0 CHECK (vat_kes >= 0),
  grand_total_kes INTEGER NOT NULL DEFAULT 0 CHECK (grand_total_kes >= 0),
  contribution_kes INTEGER NOT NULL DEFAULT 0,
  contribution_margin_bps INTEGER NOT NULL DEFAULT 0,
  deposit_percent INTEGER NOT NULL DEFAULT 70 CHECK (deposit_percent BETWEEN 1 AND 99),
  deposit_required_kes INTEGER NOT NULL DEFAULT 0 CHECK (deposit_required_kes >= 0),
  deposit_coverage_bps INTEGER NOT NULL DEFAULT 0,
  bom_complete INTEGER NOT NULL DEFAULT 0 CHECK (bom_complete IN (0,1)),
  costs_current INTEGER NOT NULL DEFAULT 0 CHECK (costs_current IN (0,1)),
  assessed_at TEXT NOT NULL,
  assessed_by TEXT REFERENCES users(user_id),
  calculation_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_quote_cost_summary_workflow
  ON project_quote_cost_summaries(organization_id, workflow_id, assessed_at DESC);

-- Append-only approval decisions, scoped to an exact quotation version.
CREATE TABLE IF NOT EXISTS project_quote_approval_records (
  approval_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  workflow_id TEXT NOT NULL REFERENCES project_workflows(workflow_id) ON DELETE CASCADE,
  version_id TEXT NOT NULL REFERENCES project_quote_versions(version_id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('PENDING','APPROVED','REJECTED','CHANGES_REQUESTED')),
  approval_type TEXT NOT NULL CHECK (approval_type IN (
    'COMMERCIAL','MARGIN_EXCEPTION','DEPOSIT_EXCEPTION','TECHNICAL_RISK','COST_EXCEPTION','FINAL_ISSUE'
  )),
  reason TEXT NOT NULL,
  exception_details_json TEXT NOT NULL DEFAULT '{}',
  requested_by TEXT REFERENCES users(user_id),
  decided_by TEXT REFERENCES users(user_id),
  requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_quote_approval_pending
  ON project_quote_approval_records(organization_id, decision, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_quote_approval_version
  ON project_quote_approval_records(organization_id, workflow_id, version_id, requested_at DESC);

-- Package catalogue is distinct from individual product identity. Published prices
-- are indicative/customer prices, not supplier acquisition costs.
CREATE TABLE IF NOT EXISTS hynova_package_catalog (
  package_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  package_code TEXT NOT NULL,
  package_name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  published_price_kes INTEGER,
  price_basis TEXT NOT NULL DEFAULT 'INDICATIVE'
    CHECK (price_basis IN ('FIXED_PUBLISHED','STARTING_FROM','INDICATIVE','SURVEY_REQUIRED')),
  includes_labour INTEGER NOT NULL DEFAULT 0 CHECK (includes_labour IN (0,1)),
  includes_transport INTEGER NOT NULL DEFAULT 0 CHECK (includes_transport IN (0,1)),
  validity_days INTEGER NOT NULL DEFAULT 14 CHECK (validity_days > 0),
  requires_site_survey INTEGER NOT NULL DEFAULT 1 CHECK (requires_site_survey IN (0,1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  source_document TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, package_code),
  UNIQUE (organization_id, package_id)
);
CREATE TABLE IF NOT EXISTS hynova_package_components (
  component_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  package_id TEXT NOT NULL,
  component_type TEXT NOT NULL CHECK (component_type IN (
    'PRODUCT','INSTALLATION_MATERIAL','LABOUR','LOGISTICS','SERVICE','OPTIONAL'
  )),
  sku TEXT,
  description TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_of_measure TEXT NOT NULL DEFAULT 'Unit',
  is_required INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0,1)),
  configuration_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (organization_id, sku)
    REFERENCES hynova_product_catalogue(organization_id, sku),
  FOREIGN KEY (organization_id, package_id)
    REFERENCES hynova_package_catalog(organization_id, package_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_hynova_packages_active
  ON hynova_package_catalog(organization_id, is_active, category);
CREATE INDEX IF NOT EXISTS idx_hynova_package_components
  ON hynova_package_components(package_id, component_type);

-- Audit events for catalogue, supplier pricing and package changes.
CREATE TABLE IF NOT EXISTS hynova_commercial_catalog_events (
  event_id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('PRODUCT','SUPPLIER','SUPPLIER_COST','PACKAGE','PACKAGE_COMPONENT')),
  entity_ref TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('CREATE','UPDATE','DEACTIVATE','PRICE_VERIFIED','IMPORT')),
  actor_user_id TEXT REFERENCES users(user_id),
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_hynova_commercial_catalog_events
  ON hynova_commercial_catalog_events(organization_id, entity_type, entity_ref, created_at DESC);
