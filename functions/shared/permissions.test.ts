import test from 'node:test';
import assert from 'node:assert/strict';
import { getHynovaPermissions, hasHynovaPermission, shapeWorkspaceCollections } from './permissions';

test('Finance receives costs, margins and payment permissions', () => {
  assert.equal(hasHynovaPermission('FINANCE', 'costs.view'), true);
  assert.equal(hasHynovaPermission('FINANCE', 'margins.view'), true);
  assert.equal(hasHynovaPermission('FINANCE', 'payments.reconcile'), true);
});

test('Operations can manage delivery but cannot view costs or margins', () => {
  assert.equal(hasHynovaPermission('OPERATIONS', 'projects.manage'), true);
  assert.equal(hasHynovaPermission('OPERATIONS', 'costs.view'), false);
  assert.equal(hasHynovaPermission('OPERATIONS', 'margins.view'), false);
});

test('Executive and Founder are summary-only roles', () => {
  for (const role of ['EXECUTIVE', 'FOUNDER']) {
    assert.equal(hasHynovaPermission(role, 'dashboard.company'), true);
    assert.equal(hasHynovaPermission(role, 'payments.view'), false);
    assert.equal(hasHynovaPermission(role, 'payroll.view'), false);
  }
  assert.equal(getHynovaPermissions('FOUNDER').includes('quotes.view'), false);
});

test('Dispatch sees only explicitly assigned jobs and no financial collections', () => {
  const result = shapeWorkspaceCollections('DISPATCH', 'user-1', 'dispatch@hynovaenterprises.com', {
    jobs: [
      { jobId: 'assigned', assignedUserId: 'user-1', siteAddress: 'Nairobi' },
      { jobId: 'other', assignedUserId: 'user-2', siteAddress: 'Nakuru' }
    ],
    payments: [{ amountKes: 50000 }],
    customers: [{ customerId: 'customer-1' }]
  });
  assert.deepEqual(result.jobs.map((job: any) => job.jobId), ['assigned']);
  assert.deepEqual(result.payments, []);
  assert.deepEqual(result.customers, []);
});

test('Sales can use customer contact data but cannot receive internal cost fields', () => {
  const result = shapeWorkspaceCollections('SALES', 'sales-1', 'sales@hynovaenterprises.com', {
    customers: [{ customerName: 'Customer', phone: '+254700000000', email: 'customer@example.com' }],
    quotes: [{ grand_total_kes: 100000, labour_kes: 20000, raw_json: '{"direct_cost":1000}' }]
  });
  assert.equal((result.customers[0] as any).phone, '+254700000000');
  assert.equal((result.quotes[0] as any).grand_total_kes, 100000);
  assert.equal('labour_kes' in (result.quotes[0] as any), false);
  assert.equal('raw_json' in (result.quotes[0] as any), false);
});
