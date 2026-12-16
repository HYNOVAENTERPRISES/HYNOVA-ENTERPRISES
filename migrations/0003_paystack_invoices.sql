-- Paystack test-mode invoices and payment attempts. Additive only; existing tables remain intact.
PRAGMA foreign_keys = ON;

CREATE TABLE invoices (
  invoice_id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  organization_id TEXT REFERENCES tenants(tenant_id),
  user_id TEXT NOT NULL REFERENCES users(user_id),
  quote_ref TEXT NOT NULL UNIQUE REFERENCES quotes(quote_ref),
  amount_kes INTEGER NOT NULL CHECK (amount_kes > 0),
  deposit_amount_kes INTEGER NOT NULL CHECK (deposit_amount_kes > 0 AND deposit_amount_kes <= amount_kes),
  currency TEXT NOT NULL DEFAULT 'KES' CHECK (currency = 'KES'),
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'paid', 'void')),
  created_at TEXT NOT NULL
);

CREATE INDEX idx_invoices_tenant_user ON invoices(tenant_id, user_id, created_at);
CREATE INDEX idx_invoices_organization ON invoices(organization_id, created_at);

CREATE TABLE payment_attempts (
  payment_id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(invoice_id),
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  user_id TEXT NOT NULL REFERENCES users(user_id),
  reference TEXT NOT NULL UNIQUE,
  amount_kes INTEGER NOT NULL CHECK (amount_kes > 0),
  payment_type TEXT NOT NULL CHECK (payment_type IN ('deposit', 'balance')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed', 'expired')),
  checkout_url TEXT,
  provider_transaction_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_payment_attempts_invoice_status ON payment_attempts(invoice_id, status, created_at);
CREATE UNIQUE INDEX idx_payment_attempts_one_pending_per_invoice
  ON payment_attempts(invoice_id) WHERE status = 'pending';
