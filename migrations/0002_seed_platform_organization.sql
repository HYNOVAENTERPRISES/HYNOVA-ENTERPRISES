-- This row already exists in both hynova-enterprises-preview and hynova-enterprises-production.
-- PLATFORM_ORGANIZATION_ID must equal this tenant_id: hynova-platform.
INSERT OR IGNORE INTO tenants (tenant_id, tenant_type, name, status, created_at)
VALUES (
  'hynova-platform',
  'organization',
  'HYNOVA Enterprises',
  'active',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
