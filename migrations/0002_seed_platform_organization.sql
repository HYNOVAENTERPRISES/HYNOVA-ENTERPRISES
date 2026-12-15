-- This stable tenant_id is the value to set as PLATFORM_ORGANIZATION_ID after applying this migration.
INSERT OR IGNORE INTO tenants (tenant_id, tenant_type, name, status, created_at)
VALUES (
  'ten_hynova_service_organization',
  'organization',
  'HYNOVA Enterprises',
  'active',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
