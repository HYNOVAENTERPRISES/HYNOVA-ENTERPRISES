import assert from 'node:assert';
import { HynovaDatabase } from '../src/server/database';

async function runSecurityTestSuite() {
  console.log('===============================================================');
  console.log('HYNOVA ENTERPRISES — MULTI-TENANT SECURITY AUDIT SUITE');
  console.log('===============================================================');

  process.env.HYNOVA_TEST_MODE = 'true';

  // -------------------------------------------------------------------------
  // TEST SECTION 1: MULTI-TENANT ISOLATION & IDOR ATTACK RESISTANCE
  // -------------------------------------------------------------------------
  console.log('\n--- 1. MULTI-TENANT ISOLATION & ZERO-TRUST AUTHORIZATION ---');

  // Create Customer A
  const tenantA = HynovaDatabase.getOrCreateTenantForPhone('+254700000001', 'Alice Mutua', 'alice@example.com');
  const sessionA = HynovaDatabase.createSession(tenantA.user_id, tenantA.tenant_id, 'CUSTOMER', '+254700000001');

  // Create Customer B
  const tenantB = HynovaDatabase.getOrCreateTenantForPhone('+254700000002', 'Bob Kamau', 'bob@example.com');
  const sessionB = HynovaDatabase.createSession(tenantB.user_id, tenantB.tenant_id, 'CUSTOMER', '+254700000002');

  assert.notStrictEqual(tenantA.tenant_id, tenantB.tenant_id, 'Distinct Tenants Allocated');
  console.log('[PASS] Tenant A (' + tenantA.tenant_id + ') != Tenant B (' + tenantB.tenant_id + ')');

  // Customer A creates a Quote
  const quoteRefA = 'HYN-QTE-ALICE-101';
  HynovaDatabase.saveQuote(tenantA.tenant_id, tenantA.user_id, {
    quoteRef: quoteRefA,
    purchaserName: 'Alice Mutua',
    projectScope: 'AI CCTV 8-Camera Perimeter System',
    hardwareSubtotalKES: 85000,
    labourKES: 18000,
    vatKES: 16480,
    grandTotalKES: 119480,
    status: 'Active Quote'
  });

  // Customer B creates a Quote
  const quoteRefB = 'HYN-QTE-BOB-202';
  HynovaDatabase.saveQuote(tenantB.tenant_id, tenantB.user_id, {
    quoteRef: quoteRefB,
    purchaserName: 'Bob Kamau',
    projectScope: '5kW Hybrid Solar System',
    hardwareSubtotalKES: 280000,
    labourKES: 45000,
    vatKES: 52000,
    grandTotalKES: 377000,
    status: 'Active Quote'
  });

  // 1. Customer A can read their own quote
  const aliceOwnQuote = HynovaDatabase.getQuoteByTenantAndRef(tenantA.tenant_id, quoteRefA);
  assert.ok(aliceOwnQuote, 'Alice can read her own quote');
  assert.strictEqual(aliceOwnQuote.quote_ref, quoteRefA);
  console.log('[PASS] Customer A Reads Own Quote');

  // 2. IDOR Attack: Customer B attempts to read Customer A quote using exact ID
  const bobAccessToAliceQuote = HynovaDatabase.getQuoteByTenantAndRef(tenantB.tenant_id, quoteRefA);
  assert.strictEqual(bobAccessToAliceQuote, null, 'IDOR Denied: Bob cannot read Alice quote');
  console.log('[PASS] IDOR Read Attack Blocked: Customer B Cannot Read Customer A Quote');

  // 3. IDOR Mutation Attack: Customer B attempts to update Alice quote status
  const bobUpdateAliceQuote = HynovaDatabase.updateQuoteStatus(tenantB.tenant_id, quoteRefA, 'Cancelled by Bob');
  assert.strictEqual(bobUpdateAliceQuote, false, 'IDOR Mutation Denied: Bob cannot modify Alice quote');
  // Verify Alice quote remains unchanged
  const aliceQuoteAfterAttack = HynovaDatabase.getQuoteByTenantAndRef(tenantA.tenant_id, quoteRefA);
  assert.strictEqual(aliceQuoteAfterAttack?.status, 'Active Quote');
  console.log('[PASS] IDOR Mutation Attack Blocked: Customer B Cannot Modify Customer A Quote');

  // 4. Customer A list query returns only Customer A quotes
  const aliceQuotesList = HynovaDatabase.getQuotesByTenant(tenantA.tenant_id);
  assert.ok(aliceQuotesList.every(q => q.tenant_id === tenantA.tenant_id));
  assert.ok(!aliceQuotesList.some(q => q.quote_ref === quoteRefB));
  console.log('[PASS] Customer A Query Strictly Isolated (Zero Leakage of Customer B Quotes)');

  // 5. Tenant Address & Support Ticket Isolation
  const addrA = HynovaDatabase.saveAddress(tenantA.tenant_id, tenantA.user_id, 'Alice Residence', 'Kiambu', 'Runda Palm Grove');
  const bobAddresses = HynovaDatabase.getAddressesByTenant(tenantB.tenant_id);
  assert.ok(!bobAddresses.some(a => a.address_id === addrA.address_id), 'Bob cannot see Alice address');
  console.log('[PASS] Customer Saved Addresses Strictly Isolated by Tenant ID');

  const ticketA = HynovaDatabase.saveSupportTicket(tenantA.tenant_id, tenantA.user_id, 'Inverter Alarm', 'Battery SOC warning on Deye 5kW');
  const bobTickets = HynovaDatabase.getSupportTicketsByTenant(tenantB.tenant_id);
  assert.ok(!bobTickets.some(t => t.ticket_id === ticketA.ticket_id), 'Bob cannot see Alice support ticket');
  console.log('[PASS] Customer Support Tickets Strictly Isolated by Tenant ID');

  // 6. Safe Account Recovery / Same-Phone Re-authentication
  const reAuthTenant = HynovaDatabase.getOrCreateTenantForPhone('+254700000001');
  assert.strictEqual(reAuthTenant.tenant_id, tenantA.tenant_id, 'Same phone number signs into existing tenant');
  assert.strictEqual(reAuthTenant.user_id, tenantA.user_id, 'User ID is stable and preserved across logins');
  console.log('[PASS] Same Phone Number Safely Reconnects to Existing Tenant Without Duplication');

  
  // -------------------------------------------------------------------------
  // TEST SECTION 4: HTTP API ATTACK SUITE (DIRECT NETWORK ADVERSARIAL TESTS)
  // -------------------------------------------------------------------------
  console.log('\n--- 4. HTTP API DIRECT NETWORK ATTACK SUITE ---');

  const http = await import('node:http');
  const { default: expressApp } = await import('../server');

  // Launch test server on dynamic port
  const server = http.createServer(expressApp);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as any).port;
  const baseUrl = 'http://localhost:' + port;

  async function apiCall(method: string, path: string, headers: Record<string, string> = {}, body?: any) {
    const res = await fetch(baseUrl + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, data: json };
  }

  // 1. Anonymous visitor cannot access customer quotes
  const anonQuotes = await apiCall('GET', '/api/customer/quotes');
  assert.strictEqual(anonQuotes.status, 401, 'Anonymous quotes access must return 401');
  console.log('[PASS] Anonymous Visitor Direct Access to /api/customer/quotes Returns 401');

  // 2. Anonymous visitor cannot access technician roster
  const anonTechs = await apiCall('GET', '/api/technicians');
  assert.strictEqual(anonTechs.status, 403, 'Anonymous technician list must return 403');
  console.log('[PASS] Anonymous Visitor Direct Access to /api/technicians Returns 403');

  // 3. Forged Role Header (Privilege Escalation Attack)
  const spoofedRole = await apiCall('GET', '/api/technicians', {
    'x-hynova-role': 'ADMIN'
  });
  assert.strictEqual(spoofedRole.status, 403, 'Forged role header without verified token must be rejected with 403');
  console.log('[PASS] Header Role Spoofing (x-hynova-role: ADMIN) Blocked with 403');

  // 4. Forged Email Header (Email Spoofing Attack)
  const spoofedEmail = await apiCall('GET', '/api/technicians', {
    'x-user-email': 'admin@hynovaenterprises.com'
  });
  assert.strictEqual(spoofedEmail.status, 403, 'Forged email header without verified token must be rejected with 403');
  console.log('[PASS] Email Spoofing Attack Blocked with 403');

  // 5. Cross-Tenant IDOR via Direct API Call
  // Customer A Quote creation
  const createQuoteRes = await apiCall('POST', '/api/sheets/quote/create', {
    Authorization: 'Bearer ' + sessionA.sessionToken
  }, {
    purchaserName: 'Alice Mutua',
    projectScope: 'AI CCTV Commercial Package',
    hardwareSubtotalKES: 50000,
    labourKES: 10000
  });
  assert.strictEqual(createQuoteRes.status, 200);
  const createdRef = createQuoteRes.data.quote.quoteRef;
  assert.ok(createdRef);

  // Customer B attempts direct API fetch of Customer A's quote
  const bobFetchAlice = await apiCall('GET', '/api/customer/quotes/' + createdRef, {
    Authorization: 'Bearer ' + sessionB.sessionToken
  });
  assert.strictEqual(bobFetchAlice.status, 403, 'Bob must receive 403 when fetching Alice quote');
  console.log('[PASS] Direct API Cross-Tenant IDOR Fetch Blocked with 403 Forbidden');

  // Customer B attempts direct API modification of Customer A's quote
  const bobPatchAlice = await apiCall('PATCH', '/api/customer/quotes/' + createdRef + '/status', {
    Authorization: 'Bearer ' + sessionB.sessionToken
  }, {
    status: 'Compromised by Attacker'
  });
  assert.strictEqual(bobPatchAlice.status, 403, 'Bob must receive 403 when modifying Alice quote');
  console.log('[PASS] Direct API Cross-Tenant IDOR Status Tampering Blocked with 403 Forbidden');

  // Customer A can fetch their own quote
  const aliceFetchOwn = await apiCall('GET', '/api/customer/quotes/' + createdRef, {
    Authorization: 'Bearer ' + sessionA.sessionToken
  });
  assert.strictEqual(aliceFetchOwn.status, 200, 'Alice can fetch her own quote');
  assert.strictEqual(aliceFetchOwn.data.quote.quote_ref, createdRef);
  console.log('[PASS] Direct API Customer A Fetch of Own Quote Returns 200');

  server.close();

  console.log('\n===============================================================');
  console.log('ALL ADVERSARIAL MULTI-TENANT & PHONE SECURITY TESTS PASSED!');
  console.log('===============================================================');
}

runSecurityTestSuite().catch(err => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
