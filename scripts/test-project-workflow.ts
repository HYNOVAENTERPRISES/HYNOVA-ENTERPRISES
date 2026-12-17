import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isAllowedProjectWorkflowTransition, getProjectWorkflowNextStatuses } from '../functions/shared/project-workflow';
import { calculateTechnicianProjectPricing } from '../functions/shared/hynova-technician-pricing';

const flow = [
  'QUOTE_DRAFT',
  'QUOTE_APPROVED',
  'CUSTOMER_ACCEPTED',
  'TECHNICIAN_ASSIGNED',
  'IN_PROGRESS',
  'AWAITING_CUSTOMER_CONFIRMATION',
  'COMPLETED'
] as const;

for (let index = 0; index < flow.length - 1; index += 1) {
  assert.equal(isAllowedProjectWorkflowTransition(flow[index], flow[index + 1]), true, `${flow[index]} must advance to ${flow[index + 1]}`);
  assert.deepEqual(getProjectWorkflowNextStatuses(flow[index]), [flow[index + 1]]);
}
assert.deepEqual(getProjectWorkflowNextStatuses('COMPLETED'), []);
assert.equal(isAllowedProjectWorkflowTransition('QUOTE_DRAFT', 'CUSTOMER_ACCEPTED'), false);
assert.equal(isAllowedProjectWorkflowTransition('IN_PROGRESS', 'COMPLETED'), false);
assert.equal(isAllowedProjectWorkflowTransition('COMPLETED', 'IN_PROGRESS'), false);
assert.deepEqual(getProjectWorkflowNextStatuses('UNKNOWN'), []);
const quotePdfRoute = new RegExp("^/api/operations/project-workflows/([^/]+)(?:/(approve|assign|start|complete|quote\\.pdf))?$");
assert.ok(quotePdfRoute.test('/api/operations/project-workflows/wf_test/quote.pdf'));
assert.ok(quotePdfRoute.test('/api/operations/project-workflows/wf_test/approve'));

const payout = calculateTechnicianProjectPricing({
  hourlyRateKes: 650,
  approvedHours: 8,
  platformMarkupBps: 2500,
  minimumPlatformFeeKes: 750
});
assert.equal(payout.technicianPayoutKes, 5200);
assert.equal(payout.platformFeeKes, 1300);
assert.equal(payout.customerTotalKes, 6500);

const migration = readFileSync(new URL('../migrations/0006_project_workflow.sql', import.meta.url), 'utf8');
for (const required of ['CREATE TABLE project_workflows', 'CREATE TABLE project_workflow_events', 'quote_token_hash', 'completion_token_hash', 'technician_payout_kes', 'payout_status']) {
  assert.ok(migration.includes(required), `Migration must include ${required}`);
}
assert.ok(!/DROP\\s+TABLE/i.test(migration), 'Workflow migration must be additive');
console.log('HYNOVA project workflow transition, payout and migration tests passed.');
