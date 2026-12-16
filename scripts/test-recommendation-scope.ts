import assert from 'node:assert/strict';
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
