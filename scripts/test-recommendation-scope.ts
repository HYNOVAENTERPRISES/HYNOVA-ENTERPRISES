import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPreliminaryAssessment } from '../functions/shared/recommendation-policy';

const cases = [
  ['Solar and backup power systems', 'I need backup power for my lights and fridge.'],
  ['CCTV installation', 'I need cameras covering the entrance to my shop.'],
  ['Intruder alarm installation', 'I need an alarm system for my shop.'],
  ['Structured network cabling', 'I need data cabling in my new office.'],
  ['Automatic gate installation', 'I need an automated gate for my driveway.'],
  ['Electric fencing', 'I need an electric fence around my property.'],
  ['Razor wire installation', 'I need razor wire on the perimeter wall.'],
  ['Biometric access control', 'I need biometric access at the staff entrance.'],
  ['Video intercom installation', 'I need a video intercom at the gate.'],
  ['Google Business Profile setup', 'I need my business profile set up on Google.'],
  ['Website design and development', 'I need a website for my business.']
] as const;

for (const [service, request] of cases) {
  const result = buildPreliminaryAssessment(service, request);
  assert.ok(result, `Expected supported explicit request for ${service}`);
  assert.equal(result.requestedService, service);
  assert.deepEqual(result.recommendations, [], 'No unrequested products or services may be suggested.');
  assert.deepEqual(result.hardwareBillOfMaterials, [], 'No equipment quantities may be fabricated.');
  assert.equal(result.estimatedProjectRangeKES, null, 'No unsupported quote range may be generated.');
  assert.equal(result.status, 'survey_required');
}

assert.equal(
  buildPreliminaryAssessment('Solar and backup power systems + CCTV installation', 'I need solar power.'),
  null,
  'A combined or unrecognized service label must not be accepted.'
);
assert.equal(
  buildPreliminaryAssessment('Solar and backup power systems', 'short'),
  null,
  'Insufficient customer detail must not produce an assessment.'
);
const repeated = buildPreliminaryAssessment('CCTV installation', 'I need cameras for the shop.');
assert.equal(repeated?.requestedService, 'CCTV installation', 'Repeated identical requests remain bounded to the same explicit category.');

for (const excluded of ['SEO and digital marketing','Plumbing and water tanks','Other technical or specialist work','Welding, fabrication and metalwork']) {
  assert.equal(buildPreliminaryAssessment(excluded, 'I need this service.'), null, `Excluded service ${excluded} must not be accepted.`);
}

console.log('Strict customer-request recommendation policy checks passed.');

const migrationSql = readFileSync(new URL('../migrations/0004_public_lead_enquiries.sql', import.meta.url), 'utf8');
assert.ok(migrationSql.includes("'CCTV installation'"), "D1 must accept service CCTV installation");
assert.ok(migrationSql.includes("'Intruder alarm installation'"), "D1 must accept service Intruder alarm installation");
assert.ok(migrationSql.includes("'Electric fencing'"), "D1 must accept service Electric fencing");
assert.ok(migrationSql.includes("'Razor wire installation'"), "D1 must accept service Razor wire installation");
assert.ok(migrationSql.includes("'Automatic gate installation'"), "D1 must accept service Automatic gate installation");
assert.ok(migrationSql.includes("'Biometric access control'"), "D1 must accept service Biometric access control");
assert.ok(migrationSql.includes("'Video intercom installation'"), "D1 must accept service Video intercom installation");
assert.ok(migrationSql.includes("'Solar and backup power systems'"), "D1 must accept service Solar and backup power systems");
assert.ok(migrationSql.includes("'Structured network cabling'"), "D1 must accept service Structured network cabling");
assert.ok(migrationSql.includes("'Google Business Profile setup'"), "D1 must accept service Google Business Profile setup");
assert.ok(migrationSql.includes("'Website design and development'"), "D1 must accept service Website design and development");
assert.match(migrationSql, /'pending_configuration', 'sent', 'partial', 'failed'/, 'D1 must accept partial email delivery status.');


const pricingUi = readFileSync(new URL('../src/components/CustomerPricingAgent.tsx', import.meta.url), 'utf8');
for (const assumedDefault of [
  'useState(8)', 'useState(4)', 'useState(2)', 'useState(12)', 'useState(10)',
  "useState('Home / bungalow')", "useState('50 × 100 ft (commonly called an eighth)')"
]) {
  assert.ok(!pricingUi.includes(assumedDefault), `Customer sizing must not prefill assumed input: ${assumedDefault}`);
}
assert.ok(pricingUi.includes("Property / environment: ${property || 'Not specified") && pricingUi.includes('notes.unshift'), 'CCTV property/environment, including an explicit unknown state, must be included in the saved quote summary');
assert.match(pricingUi, /only the listed package quantities receive an automatic package price/i, 'CCTV package pricing must not extrapolate unpublished quantities');
assert.match(pricingUi, /internal labour guide only—not a complete customer price/i, 'Labour-only biometric/network rates must not be represented as complete installed prices');
assert.match(pricingUi, /60,000–150,000 installed/i, 'Gate sizing should present a market range rather than a fabricated fixed midpoint');
assert.ok(!pricingUi.includes('base=doorCount*4500'), 'Biometric labour-only rate must not be used as the customer total');
assert.ok(!pricingUi.includes('base=networkDrops*1500'), 'Network labour-only rate must not be used as the customer total');
assert.ok(!pricingUi.includes('perimeterFeet-200'), 'Perimeter pricing must not linearly extrapolate unsupported plot sizes');
const pricingPolicy = readFileSync(new URL('../src/data/hynovaPricingPolicy.ts', import.meta.url), 'utf8');
assert.ok(!pricingPolicy.includes('15,000') && !pricingPolicy.includes('negotiationFloor'), 'Internal GBP negotiation floor must not be shipped in the public pricing module');

assert.ok(pricingUi.includes('Upgrade recorder storage from 1TB to 4TB (+KES 13,000 before VAT)'), 'CCTV storage upgrade must be an explicit optional selection');
assert.ok(pricingUi.includes("useState(false)") && pricingUi.includes('checked={upgradeStorage}'), 'CCTV storage upgrade must not be preselected');

assert.match(pricingUi, /transportApplicable=\['CCTV installation'.*'Structured network cabling'\]/, 'Transport allowance must be limited to on-site installation categories');
