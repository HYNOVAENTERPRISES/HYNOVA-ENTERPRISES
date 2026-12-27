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

test('Role-by-role permission matrix preserves separation of duties', () => {
  const matrix: Record<string,{allow:string[];deny:string[]}> = {
    OWNER:{allow:['quotes.approve','projects.manage','payments.view','payments.reconcile','costs.view','margins.view','roles.assign'],deny:[]},
    ADMIN:{allow:['quotes.approve','projects.manage','team.invite','system.configure'],deny:['payments.view','costs.view','margins.view','payroll.view']},
    SALES:{allow:['enquiries.manage','customers.view','quotes.prepare','projects.view'],deny:['quotes.approve','payments.view','costs.view','projects.manage']},
    OPERATIONS:{allow:['enquiries.manage','customers.view','projects.manage','technicians.manage'],deny:['payments.view','costs.view','margins.view','payroll.view']},
    DISPATCH:{allow:['projects.view','jobs.view_assigned','jobs.manage_dispatch'],deny:['customers.view','payments.view','costs.view','projects.manage']},
    FINANCE:{allow:['dashboard.company','quotes.view','costs.view','margins.view','payments.view','payments.reconcile'],deny:['customers.view','projects.manage','technicians.manage']},
    EXECUTIVE:{allow:['dashboard.company','enquiries.view','quotes.view','projects.view','invoices.view'],deny:['customers.view','payments.view','costs.view','margins.view','payroll.view','projects.manage']},
    FOUNDER:{allow:['dashboard.company','enquiries.view','projects.view'],deny:['quotes.view','payments.view','payroll.view','customers.view']}
  };
  for(const [role,permissions] of Object.entries(matrix)){
    for(const permission of permissions.allow)assert.equal(hasHynovaPermission(role,permission as any),true,role+' should have '+permission);
    for(const permission of permissions.deny)assert.equal(hasHynovaPermission(role,permission as any),false,role+' must not have '+permission);
  }
});

test('Finance and Operations see the same delivery record with different financial visibility', () => {
  const source={jobs:[{jobId:'job-1',siteAddress:'Nairobi',deposit_required_kes:70000,paid_kes:70000,invoice_id:'invoice-1',direct_cost_kes:50000}],payments:[{amountKes:70000}],customers:[{customerName:'Client',email:'client@example.com'}]};
  const operations=shapeWorkspaceCollections('OPERATIONS','ops-1','ops@example.com',source);
  const finance=shapeWorkspaceCollections('FINANCE','finance-1','finance@example.com',source);
  assert.equal(operations.jobs.length,1);
  assert.equal('deposit_required_kes' in (operations.jobs[0] as any),false);
  assert.equal('invoice_id' in (operations.jobs[0] as any),false);
  assert.equal('direct_cost_kes' in (operations.jobs[0] as any),false);
  assert.equal(finance.jobs.length,1);
  assert.equal((finance.jobs[0] as any).deposit_required_kes,70000);
  assert.equal((finance.jobs[0] as any).invoice_id,'invoice-1');
  assert.equal(finance.customers.length,0);
});
