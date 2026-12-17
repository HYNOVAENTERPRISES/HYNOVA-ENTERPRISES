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
