PRAGMA foreign_keys = ON;

CREATE TABLE tenants (
  tenant_id TEXT PRIMARY KEY,
  tenant_type TEXT NOT NULL CHECK (tenant_type IN ('customer', 'organization')),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  user_id TEXT PRIMARY KEY,
  firebase_uid TEXT UNIQUE,
  phone TEXT UNIQUE,
  email TEXT,
  display_name TEXT,
  created_at TEXT NOT NULL,
  CHECK (firebase_uid IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE tenant_memberships (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  user_id TEXT NOT NULL REFERENCES users(user_id),
  role TEXT NOT NULL CHECK (role IN (
    'CUSTOMER', 'OWNER', 'ADMIN', 'SALES', 'TECHNICIAN', 'SUPPLIER',
    'PARTNER', 'DISPATCH', 'OPERATIONS', 'FINANCE', 'EXECUTIVE'
  )),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, user_id)
);

CREATE INDEX idx_tenant_memberships_user ON tenant_memberships(user_id, status);
CREATE UNIQUE INDEX idx_one_customer_tenant_per_user
  ON tenant_memberships(user_id)
  WHERE role = 'CUSTOMER';

CREATE TABLE sessions (
  session_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(user_id),
  tenant_id TEXT REFERENCES tenants(tenant_id),
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_sessions_token_hash ON sessions(token_hash);

CREATE TABLE organization_invites (
  invite_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'SALES', 'TECHNICIAN', 'SUPPLIER', 'PARTNER', 'DISPATCH', 'OPERATIONS', 'FINANCE')),
  token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL REFERENCES users(user_id),
  expires_at INTEGER NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_org_invites_email ON organization_invites(email, expires_at);

CREATE TABLE otp_verifications (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_request_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'expired', 'exhausted', 'superseded')),
  expires_at INTEGER NOT NULL,
  resend_available_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_otp_phone ON otp_verifications(phone, status, expires_at);

CREATE TABLE otp_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

CREATE TABLE quotes (
  quote_ref TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  organization_id TEXT REFERENCES tenants(tenant_id),
  user_id TEXT NOT NULL REFERENCES users(user_id),
  purchaser_name TEXT NOT NULL,
  project_scope TEXT NOT NULL,
  hardware_subtotal_kes INTEGER NOT NULL,
  labour_kes INTEGER NOT NULL,
  vat_kes INTEGER NOT NULL,
  grand_total_kes INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active Quote',
  created_at TEXT NOT NULL,
  raw_json TEXT
);

CREATE INDEX idx_quotes_tenant ON quotes(tenant_id, created_at);
CREATE INDEX idx_quotes_organization ON quotes(organization_id, created_at);

CREATE TABLE orders (
  order_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  organization_id TEXT REFERENCES tenants(tenant_id),
  user_id TEXT NOT NULL REFERENCES users(user_id),
  quote_ref TEXT NOT NULL REFERENCES quotes(quote_ref),
  amount_kes INTEGER NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'Escrow Pending',
  escrow_status TEXT NOT NULL DEFAULT 'Unfunded',
  created_at TEXT NOT NULL
);

CREATE INDEX idx_orders_tenant ON orders(tenant_id, created_at);
CREATE INDEX idx_orders_organization ON orders(organization_id, created_at);

CREATE TABLE jobs (
  job_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  organization_id TEXT REFERENCES tenants(tenant_id),
  user_id TEXT NOT NULL REFERENCES users(user_id),
  order_id TEXT REFERENCES orders(order_id),
  technician_id TEXT,
  site_location TEXT,
  status TEXT NOT NULL DEFAULT 'Queued for Dispatch',
  created_at TEXT NOT NULL
);

CREATE INDEX idx_jobs_tenant ON jobs(tenant_id, created_at);
CREATE INDEX idx_jobs_organization ON jobs(organization_id, created_at);

CREATE TABLE addresses (
  address_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  user_id TEXT NOT NULL REFERENCES users(user_id),
  label TEXT NOT NULL,
  county TEXT NOT NULL,
  estate_or_landmark TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_addresses_tenant ON addresses(tenant_id, created_at);

CREATE TABLE support_tickets (
  ticket_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  organization_id TEXT REFERENCES tenants(tenant_id),
  user_id TEXT NOT NULL REFERENCES users(user_id),
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open',
  created_at TEXT NOT NULL
);

CREATE INDEX idx_support_tenant ON support_tickets(tenant_id, created_at);
CREATE INDEX idx_support_organization ON support_tickets(organization_id, created_at);

CREATE TABLE tenant_records (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  organization_id TEXT REFERENCES tenants(tenant_id),
  collection TEXT NOT NULL,
  record_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, collection, record_id)
);

CREATE INDEX idx_tenant_records_organization ON tenant_records(organization_id, collection, created_at);
