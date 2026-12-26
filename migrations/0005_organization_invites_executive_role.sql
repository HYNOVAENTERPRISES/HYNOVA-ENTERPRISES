-- 0005: allow EXECUTIVE invitations.
-- Apply only to databases whose organization_invites table still has the
-- original eight-role CHECK constraint. The HYNOVA Preview database was
-- manually migrated and validated on 2026-12-26; DO NOT rerun there.
-- Production has NOT been migrated. Obtain separate production approval first.
--
-- This is a table rebuild because SQLite cannot alter a CHECK constraint.

CREATE TABLE organization_invites_new (
  invite_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'ADMIN','SALES','TECHNICIAN','SUPPLIER','PARTNER',
    'DISPATCH','OPERATIONS','FINANCE','EXECUTIVE'
  )),
  token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL REFERENCES users(user_id),
  expires_at INTEGER NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO organization_invites_new (
  invite_id, tenant_id, email, role, token_hash,
  invited_by, expires_at, accepted_at, created_at
)
SELECT
  invite_id, tenant_id, email, role, token_hash,
  invited_by, expires_at, accepted_at, created_at
FROM organization_invites;

DROP TABLE organization_invites;

ALTER TABLE organization_invites_new
RENAME TO organization_invites;

CREATE INDEX idx_org_invites_email
ON organization_invites(email, expires_at);
