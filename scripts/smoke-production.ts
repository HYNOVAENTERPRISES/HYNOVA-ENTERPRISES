const baseUrlValue = process.env.PRODUCTION_SMOKE_BASE_URL?.trim();
const expectedTenantId = process.env.PRODUCTION_SMOKE_EXPECTED_TENANT_ID?.trim();
if (!baseUrlValue || !expectedTenantId) throw new Error('Production smoke test requires PRODUCTION_SMOKE_BASE_URL and PRODUCTION_SMOKE_EXPECTED_TENANT_ID');
const baseUrl = new URL(baseUrlValue);
const unauthenticatedStaffRead = await fetch(new URL('/api/sheets/worksheets', baseUrl));
if (unauthenticatedStaffRead.status !== 401) throw new Error('Unauthenticated staff route returned HTTP ' + unauthenticatedStaffRead.status + '; expected 401');
console.log('PASS unauthenticated staff route rejected with HTTP 401');
const idToken = process.env.PRODUCTION_SMOKE_FIREBASE_ID_TOKEN?.trim();
const sessionToken = process.env.PRODUCTION_SMOKE_SESSION_TOKEN?.trim();
if (idToken && sessionToken) {
  const scopedRead = await fetch(new URL('/api/customer/quotes', baseUrl), { headers: { Authorization: 'Bearer ' + idToken, 'X-Session-Token': sessionToken } });
  if (!scopedRead.ok) throw new Error('Tenant-scoped quotes read failed with HTTP ' + scopedRead.status);
  const payload = await scopedRead.json() as { success?: boolean; tenantId?: string };
  if (payload.success !== true || payload.tenantId !== expectedTenantId) throw new Error('Tenant-scoped quotes read returned unexpected tenant context');
  console.log('PASS Google-authenticated tenant-scoped customer quotes read');
} else console.log('SKIP authenticated tenant read: set both Google ID token and session smoke secrets');
