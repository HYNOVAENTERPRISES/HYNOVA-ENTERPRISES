const required = [
  'PRODUCTION_SMOKE_BASE_URL',
  'PRODUCTION_SMOKE_SESSION_TOKEN',
  'PRODUCTION_SMOKE_EXPECTED_TENANT_ID',
] as const;

const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  throw new Error('Production smoke test is missing required settings: ' + missing.join(', '));
}

const baseUrl = new URL(process.env.PRODUCTION_SMOKE_BASE_URL!);
const expectedTenantId = process.env.PRODUCTION_SMOKE_EXPECTED_TENANT_ID!;
const sessionToken = process.env.PRODUCTION_SMOKE_SESSION_TOKEN!;

const scopedRead = await fetch(new URL('/api/customer/quotes', baseUrl), {
  headers: { Authorization: 'Bearer ' + sessionToken },
});
if (!scopedRead.ok) {
  throw new Error('Tenant-scoped quotes read failed with HTTP ' + scopedRead.status);
}
const payload = await scopedRead.json() as { success?: boolean; tenantId?: string };
if (payload.success !== true || payload.tenantId !== expectedTenantId) {
  throw new Error('Tenant-scoped quotes read returned an unexpected tenant context');
}
console.log('PASS tenant-scoped customer quotes read');

const unauthenticatedStaffRead = await fetch(new URL('/api/sheets/worksheets', baseUrl));
if (unauthenticatedStaffRead.status !== 401) {
  throw new Error('Unauthenticated staff route returned HTTP ' + unauthenticatedStaffRead.status + '; expected 401');
}
console.log('PASS unauthenticated staff route rejected with HTTP 401');
