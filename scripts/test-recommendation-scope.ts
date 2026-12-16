import assert from 'node:assert/strict';
import { buildPreliminaryAssessment } from '../functions/shared/recommendation-policy';

const cases = [
  ['Solar & backup power', 'I need backup power for my lights and fridge.'],
  ['CCTV & security', 'I need cameras covering the entrance to my shop.'],
  ['Internet & networking', 'I need better Wi-Fi coverage in my office.'],
  ['Gates & access control', 'I need an electric gate for my driveway.']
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
  buildPreliminaryAssessment('Solar & backup power + CCTV', 'I need solar power.'),
  null,
  'A combined or unrecognized service label must not be accepted.'
);
assert.equal(
  buildPreliminaryAssessment('Solar & backup power', 'short'),
  null,
  'Insufficient customer detail must not produce an assessment.'
);
assert.equal(
  buildPreliminaryAssessment('CCTV & security', 'I need cameras for the shop.'),
  buildPreliminaryAssessment('CCTV & security', 'I need cameras for the shop.') && true
    ? buildPreliminaryAssessment('CCTV & security', 'I need cameras for the shop.')?.requestedService
    : null,
  'Repeated identical requests remain bounded to the same explicit category.'
);

console.log('Strict customer-request recommendation policy checks passed.');
