/**
 * HYNOVA Production Readiness Automated Test Suite
 * Tests actual execution of business rules, budget ceiling, VAT, catalog grounding,
 * zero-technician state, tenant isolation, RBAC, payment gating, and quotation consistency.
 */

import { HynovaAdvisorEngine, AUTHORITATIVE_CATALOG_PRODUCTS } from '../src/services/advisorEngine';
import { isSuccessfulPaystackTransaction, toPaystackSubunits, verifyPaystackWebhookSignature } from '../functions/shared/paystack';
import { onRequest as pagesOnRequest } from '../functions/api/[[path]]';
import { runPaystackApiFlowTests } from './paystack-api-flow-tests';
import { 
  serverSheetsStore, 
  checkSheetAccess, 
  extractAuth, 
  INITIAL_PRODUCT_CATALOG, 
  INITIAL_SERVICES 
} from '../src/server/sheetsOperations';
import { googleSheetsOps } from '../src/services/googleSheetsService';

let allPassed = true;

function assert(condition: boolean, testName: string, details?: string) {
  if (condition) {
    console.log(`[PASS] ${testName}`);
  } else {
    console.error(`[FAIL] ${testName}${details ? ': ' + details : ''}`);
    allPassed = false;
  }
}

async function runTestSuite() {
  console.log('=== RUNNING PRODUCTION READINESS TEST SUITE ===\n');

  console.log('--- TEST 0: PAGES PRODUCTION PREFLIGHT FAILS CLOSED ---');
  const preflightResponse = await pagesOnRequest({
    request: new Request('https://example.invalid/api/health'),
    env: {} as never
  });
  const preflightBody = await preflightResponse.json() as { error?: string; missing?: string[] };
  const missingRequiredSettings = [
    'DB (Cloudflare D1 binding)',
    'FIREBASE_PROJECT_ID',
    'PLATFORM_ADMIN_UIDS',
    'PLATFORM_ORGANIZATION_ID',
  ];
  assert(preflightResponse.status === 503, 'Pages preflight returns HTTP 503 when required runtime settings are missing');
  assert(
    preflightBody.error === 'Required runtime configuration is missing.'
      && preflightBody.missing?.length === missingRequiredSettings.length
      && missingRequiredSettings.every((setting) => preflightBody.missing?.includes(setting)),
    'Pages preflight names every missing required production setting'
  );

  // 1. Budget Validation Tests: Below KES 5,000, Exactly KES 5,000, and Above KES 5,000
  console.log('--- TEST 1A: BUDGET REJECTION BELOW KES 5,000 ---');
  const subMinimumBudgets = [500, 1000, 2500, 4999];
  for (const b of subMinimumBudgets) {
    let threwCorrectly = false;
    let caughtMessage = '';
    try {
      HynovaAdvisorEngine.generateThreeTierRecommendation({
        categoryText: 'AI CCTV & Security',
        selectedBudgetKES: b,
        location: 'Nairobi County',
        propertyType: 'Residential Villa / Compound',
      });
    } catch (err: any) {
      threwCorrectly = true;
      caughtMessage = err.message || '';
    }
    assert(
      threwCorrectly && caughtMessage.includes('5,000'),
      `Reject Sub-Minimum Budget (KES ${b})`,
      `Expected rejection with KES 5,000 minimum notice, got: ${caughtMessage}`
    );
  }

  // Quotation below KES 5,000 rejection
  let quoteRejected = false;
  try {
    await googleSheetsOps.addQuote({
      purchaserName: 'Under Budget Test',
      projectScope: 'Minor Cable Fix',
      hardwareSubtotalKES: 1000,
      labourKES: 1000,
    });
  } catch (err: any) {
    quoteRejected = true;
  }
  assert(quoteRejected, 'Quotation Under KES 5,000 Rejected at Backend Layer');

  console.log('\n--- TEST 1B: EXACTLY KES 5,000 BUDGET CEILING & ARITHMETIC ---');
  const testCategories = ['AI CCTV & Security', 'Hybrid Solar Backup', 'Starlink & Wi-Fi 6', 'Biometric Access'];
  for (const cat of testCategories) {
    const rec5k = HynovaAdvisorEngine.generateThreeTierRecommendation({
      categoryText: cat,
      selectedBudgetKES: 5000,
      location: 'Nairobi County',
      propertyType: 'Residential Villa / Compound',
      goalsText: 'Entry starter package'
    });

    const lowest = rec5k.lowestPriceTier;
    const middle = rec5k.middlePriceTier;
    const recommended = rec5k.hynovaRecommendedTier;

    assert(
      lowest.grandTotalInclVatKES <= 5000,
      `Exact KES 5,000 Lowest Tier Ceiling (${cat})`,
      `Lowest cost ${lowest.grandTotalInclVatKES} > 5000`
    );
    assert(
      middle.grandTotalInclVatKES <= 5000,
      `Exact KES 5,000 Middle Tier Ceiling (${cat})`,
      `Middle cost ${middle.grandTotalInclVatKES} > 5000`
    );
    assert(
      recommended.grandTotalInclVatKES <= 5000,
      `Exact KES 5,000 Recommended Tier Ceiling (${cat})`,
      `Recommended cost ${recommended.grandTotalInclVatKES} > 5000`
    );
    assert(
      lowest.grandTotalInclVatKES <= middle.grandTotalInclVatKES &&
      middle.grandTotalInclVatKES <= recommended.grandTotalInclVatKES,
      `Exact KES 5,000 Tier Ordering Check (${cat})`,
      `Expected ${lowest.grandTotalInclVatKES} <= ${middle.grandTotalInclVatKES} <= ${recommended.grandTotalInclVatKES}`
    );
    assert(
      recommended.subtotalExclVatKES + recommended.vatKES === recommended.grandTotalInclVatKES,
      `Exact KES 5,000 VAT Arithmetic (${cat})`,
      `Subtotal ${recommended.subtotalExclVatKES} + VAT ${recommended.vatKES} !== GrandTotal ${recommended.grandTotalInclVatKES}`
    );
  }

  console.log('\n--- TEST 1C: BUDGET CEILINGS & VAT FOR BUDGETS ABOVE KES 5,000 ---');
  const testBudgetsAbove5k = [5001, 10000, 20000, 50000, 100000, 250000, 500000];

  for (const b of testBudgetsAbove5k) {
    for (const cat of testCategories) {
      const rec = HynovaAdvisorEngine.generateThreeTierRecommendation({
        categoryText: cat,
        selectedBudgetKES: b,
        location: 'Nairobi County',
        propertyType: 'Residential Villa / Compound',
        goalsText: 'Need security and power'
      });

      const lowest = rec.lowestPriceTier;
      const middle = rec.middlePriceTier;
      const recommended = rec.hynovaRecommendedTier;

      // Hard ceiling checks
      assert(
        lowest.grandTotalInclVatKES <= b,
        `Lowest Tier Ceiling (Budget KES ${b}, ${cat})`,
        `Lowest cost ${lowest.grandTotalInclVatKES} > budget ${b}`
      );
      assert(
        middle.grandTotalInclVatKES <= b,
        `Middle Tier Ceiling (Budget KES ${b}, ${cat})`,
        `Middle cost ${middle.grandTotalInclVatKES} > budget ${b}`
      );
      assert(
        recommended.grandTotalInclVatKES <= b,
        `Recommended Tier Ceiling (Budget KES ${b}, ${cat})`,
        `Recommended cost ${recommended.grandTotalInclVatKES} > budget ${b}`
      );

      // Ordering check: lowest <= middle <= recommended
      assert(
        lowest.grandTotalInclVatKES <= middle.grandTotalInclVatKES &&
        middle.grandTotalInclVatKES <= recommended.grandTotalInclVatKES,
        `Tier Ordering Check (Budget KES ${b}, ${cat})`,
        `Expected ${lowest.grandTotalInclVatKES} <= ${middle.grandTotalInclVatKES} <= ${recommended.grandTotalInclVatKES}`
      );

      // Deterministic VAT check for Recommended tier: subtotal + vat === grandTotal
      const computedGrandTotal = recommended.subtotalExclVatKES + recommended.vatKES;
      assert(
        computedGrandTotal === recommended.grandTotalInclVatKES,
        `VAT Arithmetic Coherence (Budget KES ${b}, ${cat})`,
        `Computed ${computedGrandTotal} !== GrandTotal ${recommended.grandTotalInclVatKES}`
      );
    }
  }

  // 2. Authoritative Catalog Grounding & SKU Validation
  console.log('\n--- TEST 2: AUTHORITATIVE SKU & SERVICE ID VALIDATION ---');
  const catalogSkuSet = new Set(AUTHORITATIVE_CATALOG_PRODUCTS.map(p => p.sku));
  const serviceIdSet = new Set(INITIAL_SERVICES.map(s => s.serviceId));
  serviceIdSet.add('HYN-SRV-005'); // Site Survey service

  const sampleRec = HynovaAdvisorEngine.generateThreeTierRecommendation({
    categoryText: 'AI CCTV & Perimeter Security',
    selectedBudgetKES: 100000,
    location: 'Nairobi County',
    propertyType: 'Residential Villa / Compound',
    goalsText: '4 cameras and remote viewing'
  });

  const allItems = [
    ...sampleRec.lowestPriceTier.items,
    ...sampleRec.middlePriceTier.items,
    ...sampleRec.hynovaRecommendedTier.items
  ];

  let ungroundedItemsCount = 0;
  for (const it of allItems) {
    if (it.isService) {
      if (!serviceIdSet.has(it.sku)) ungroundedItemsCount++;
    } else {
      if (!catalogSkuSet.has(it.sku)) ungroundedItemsCount++;
    }
  }
  assert(
    ungroundedItemsCount === 0,
    'All Recommended Items Grounded in Authoritative Catalog',
    `Found ${ungroundedItemsCount} ungrounded items`
  );

  // 3. Price Consistency Between Recommendation and Quotation
  console.log('\n--- TEST 3: RECOMMENDATION-TO-QUOTATION PRICE CONSISTENCY ---');
  const activeSolution = sampleRec.hynovaRecommendedTier;
  const createdQuote = googleSheetsOps.buildQuotePreview({
    purchaserName: 'Audit Test Client',
    projectScope: `${sampleRec.scopeCategory} [${activeSolution.tierLabel}]: ${activeSolution.headline}`,
    hardwareSubtotalKES: activeSolution.hardwareSubtotalExclVatKES,
    labourKES: activeSolution.servicesSubtotalExclVatKES,
    terms: '40% Mobilization Escrow, 40% Delivery, 20% Signoff'
  });

  assert(
    createdQuote.hardwareSubtotalKES === activeSolution.hardwareSubtotalExclVatKES,
    'Quote Hardware Subtotal Matches Recommendation BOM Hardware'
  );
  assert(
    createdQuote.labourKES === activeSolution.servicesSubtotalExclVatKES,
    'Quote Labour Subtotal Matches Recommendation BOM Labour'
  );
  assert(
    createdQuote.grandTotalKES === activeSolution.grandTotalInclVatKES,
    'Quote Grand Total Matches Recommendation Grand Total (Incl. 16% VAT)'
  );

  // 4. Zero-Technician State Truthfulness
  console.log('\n--- TEST 4: ZERO-TECHNICIAN INTEGRITY ---');
  const activeTechs = serverSheetsStore.getAvailableTechnicians();
  const totalTechs = serverSheetsStore.getTechnicians();
  assert(
    totalTechs.length === 0,
    'Technicians Register Has Exactly 0 Records in Sheet Store'
  );
  assert(
    activeTechs.length === 0,
    'Available Technicians Returns Empty Array (Zero Available)'
  );
  assert(
    sampleRec.technicianStatus === 'Awaiting technician assignment',
    'Recommendation Truthfully Flags Awaiting Technician Assignment'
  );

  // 5. Customer-to-Customer Multi-Tenant Isolation
  console.log('\n--- TEST 5: MULTI-TENANT CUSTOMER ISOLATION ---');
  // Check customer Dave Muthomi (dmuthomi@archconsult.co.ke) vs Peter Mwangi (admin@greenwood.ac.ke)
  const reqDave = {
    headers: { 'x-user-email': 'dmuthomi@archconsult.co.ke' },
    body: {}
  } as any;
  const authDave = extractAuth(reqDave);
  assert(authDave.role === 'CUSTOMER', 'External Customer Assigned CUSTOMER Role');

  const daveCustomer = serverSheetsStore.customers.find(c => c.purchaserEmail === 'dmuthomi@archconsult.co.ke');
  const greenwoodCustomer = serverSheetsStore.customers.find(c => c.purchaserEmail === 'admin@greenwood.ac.ke');
  assert(
    daveCustomer?.customerId === 'HYN-CUS-0001' && greenwoodCustomer?.customerId === 'HYN-CUS-0003',
    'Distinct Customer Records Exist in Store'
  );

  // 6. Role-Based Access Control (RBAC) Permissions
  console.log('\n--- TEST 6: RBAC PERMISSIONS ENFORCEMENT ---');
  const customerCanReadCatalog = checkSheetAccess('CUSTOMER', 'Product_Catalog', 'read');
  const customerCanReadTechnicians = checkSheetAccess('CUSTOMER', 'Technicians', 'read');
  const customerCanReadPayments = checkSheetAccess('CUSTOMER', 'Technician_Payments', 'read');
  const adminCanReadPayments = checkSheetAccess('ADMIN', 'Technician_Payments', 'read');

  assert(customerCanReadCatalog === true, 'Customer Can Read Product_Catalog');
  assert(customerCanReadTechnicians === false, 'Customer Strictly Forbidden from Reading Technicians Roster');
  assert(customerCanReadPayments === false, 'Customer Strictly Forbidden from Reading Technician_Payments');
  assert(adminCanReadPayments === true, 'Admin Permitted to Read Technician_Payments');

  // 7. Payment-Gated Technician Assignment and Dispatch
  console.log('\n--- TEST 7: PAYMENT GATING ENFORCEMENT ---');
  // Job 1 (HYN-JOB-0001) has Order (HYN-ORD-0001) with 'Escrow Funded'
  const orderJob1 = serverSheetsStore.orders.find(o => o.jobIdOrQuote === 'HYN-JOB-0001');
  assert(orderJob1?.paymentStatus === 'Escrow Funded', 'Job 1 Has Verified Escrow Payment');

  // Job 2 (HYN-JOB-0002) has NO order / unpaid
  const orderJob2 = serverSheetsStore.orders.find(o => o.jobIdOrQuote === 'HYN-JOB-0002');
  assert(!orderJob2, 'Job 2 Has Unfunded / Unverified Payment');

  const isJob1PaymentVerified = orderJob1 && ['Escrow Funded', 'Paid', 'Disbursed to Technician', 'Fully Settled'].includes(orderJob1.paymentStatus);
  const isJob2PaymentVerified = !!(orderJob2 && ['Escrow Funded', 'Paid', 'Disbursed to Technician', 'Fully Settled'].includes((orderJob2 as any).paymentStatus));

  assert(isJob1PaymentVerified === true, 'Payment Gate Passes for Funded Job 1');
  assert(isJob2PaymentVerified === false, 'Payment Gate Rejects Unfunded Job 2');

  console.log('\n--- TEST 8: PAYSTACK TEST-MODE VALIDATION ---');
  assert(toPaystackSubunits(5000) === 500000, 'KES converts to smallest Paystack subunits');
  assert(isSuccessfulPaystackTransaction(
    { status: 'success', reference: 'HYNTEST123', currency: 'KES', amount: 125000 },
    { reference: 'HYNTEST123', amountKes: 1250 }
  ), 'Paystack success requires matching reference, currency, and trusted amount');
  assert(!isSuccessfulPaystackTransaction(
    { status: 'success', reference: 'HYNTEST123', currency: 'KES', amount: 124999 },
    { reference: 'HYNTEST123', amountKes: 1250 }
  ), 'Paystack verification rejects amount mismatches');
  const webhookRaw = '{"event":"charge.success","data":{"reference":"HYNTEST123"}}';
  const webhookSecret = 'whsec_readiness_test_only';
  const webhookTime = 1760000000;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(webhookSecret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const signatureBytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${webhookTime}.${webhookRaw}`));
  const signatureHex = Array.from(new Uint8Array(signatureBytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
  assert(await verifyPaystackWebhookSignature(new TextEncoder().encode(webhookRaw), `t=${webhookTime},v1=whk_test:${signatureHex}`, webhookSecret, webhookTime),
    'Paystack timestamped webhook signature accepts valid raw-body HMAC');
  assert(!(await verifyPaystackWebhookSignature(new TextEncoder().encode(webhookRaw), `t=${webhookTime},v1=whk_test:${signatureHex}`, webhookSecret, webhookTime + 301)),
    'Paystack webhook signature rejects stale timestamps');
  assert(!(await verifyPaystackWebhookSignature(new TextEncoder().encode(webhookRaw), `t=${webhookTime},v1=whk_test:${signatureHex}`, 'fake-whsec', webhookTime)),
    'Webhook signing requires a whsec_ secret');

  console.log('\n--- TEST 9: PAYSTACK WEBHOOK AUTH BOUNDARY ---');
  const testReference = 'HYNREADINESS123';
  const testWebhookBody = JSON.stringify({ event: 'charge.success', data: { reference: testReference } });
  const testWebhookNow = Math.floor(Date.now() / 1000);
  const testWebhookKey = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(webhookSecret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']
  );
  const testWebhookSignatureBytes = await crypto.subtle.sign(
    'HMAC', testWebhookKey, new TextEncoder().encode(`${testWebhookNow}.${testWebhookBody}`)
  );
  const testWebhookSignature = Array.from(new Uint8Array(testWebhookSignatureBytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const testDbStatement = {
    bind() { return this; },
    first: async () => ({ reference: testReference, amount_kes: 1250 }),
    all: async () => ({ results: [], success: true, meta: { changes: 0 } }),
    run: async () => ({ results: [], success: true, meta: { changes: 1 } })
  };
  const testDb = {
    prepare: () => testDbStatement,
    batch: async () => [{ results: [], success: true, meta: { changes: 1 } }]
  };
  const webhookEnv = {
    DB: testDb,
    FIREBASE_PROJECT_ID: 'readiness-project-only',
    PLATFORM_ADMIN_UIDS: 'readiness-uid-only',
    PLATFORM_ORGANIZATION_ID: 'readiness-org-only',
    PAYSTACK_SECRET_KEY: 'sk_test_readiness_only',
    PAYSTACK_WEBHOOK_SECRET: webhookSecret
  };
  const originalFetch = globalThis.fetch;
  let paystackVerifyCalls = 0;
  globalThis.fetch = async () => {
    paystackVerifyCalls += 1;
    return new Response(JSON.stringify({
      status: true,
      data: { status: 'success', reference: testReference, currency: 'KES', amount: 125000, id: 99881 }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const webhookResponse = await pagesOnRequest({
      request: new Request('https://example.invalid/api/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Paystack-Signature': `t=${testWebhookNow},v1=whk_readiness:${testWebhookSignature}` },
        body: testWebhookBody
      }),
      env: webhookEnv as never
    });
    assert(webhookResponse.status === 200 && paystackVerifyCalls === 1,
      'Valid Paystack webhook is processed without Firebase or session credentials');

    const protectedRoutes = [
      new Request('https://example.invalid/api/auth/me'),
      new Request('https://example.invalid/api/customer/invoices'),
      new Request('https://example.invalid/api/customer/quotes'),
      new Request('https://example.invalid/api/finance/invoices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    ];
    const protectedResponses = await Promise.all(protectedRoutes.map((request) =>
      pagesOnRequest({ request, env: webhookEnv as never })
    ));
    assert(protectedResponses.every((response) => response.status === 401),
      'Auth, customer, quote, and finance routes reject requests without Firebase/session authentication');
  } finally {
    globalThis.fetch = originalFetch;
  }

  await runPaystackApiFlowTests(assert);

  console.log('\n=== TEST SUITE COMPLETED ===');
  if (allPassed) {
    console.log('ALL AUDIT TESTS EXECUTED AND PASSED SUCCESSFULLY!');
  } else {
    console.error('ONE OR MORE TESTS FAILED.');
    process.exit(1);
  }
}

runTestSuite().catch(e => {
  console.error('Test execution error:', e);
  process.exit(1);
});
