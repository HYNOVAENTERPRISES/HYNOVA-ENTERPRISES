import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../migrations/0016_project_procurement_lifecycle.sql', import.meta.url), 'utf8');
const requiredTables = [
  'project_procurement_requests','project_procurement_approvals','project_purchase_orders',
  'project_purchase_order_lines','project_goods_receipts','project_goods_receipt_lines',
  'project_material_dispatches','project_material_dispatch_lines',
  'project_technician_material_requests','project_material_movements',
  'project_cost_reconciliations','project_supplier_obligations'
];
for (const table of requiredTables) assert.match(sql, new RegExp('CREATE TABLE IF NOT EXISTS '+table+'\\b'));
for (const approval of ['TECHNICAL','COMMERCIAL','FUNDING']) assert.ok(sql.includes("'"+approval+"'"));
assert.match(sql, /UNIQUE \(organization_id, procurement_request_id, approval_type\)/);
assert.match(sql, /verified_customer_deposit_kes/);
assert.match(sql, /delivery_mode IN \('DIRECT_TO_SITE','TECHNICIAN_COLLECTION','CONSOLIDATE_THEN_DISPATCH'\)/);
assert.match(sql, /quantity_received = quantity_accepted \+ quantity_rejected/);
assert.match(sql, /quantity_accepted = 0 OR specification_match = 1/);
assert.match(sql, /project_material_movements/);
assert.match(sql, /project_cost_reconciliations/);
assert.match(sql, /project_supplier_obligations/);
assert.doesNotMatch(sql, /DROP\\s+TABLE/i);
console.log('HYNOVA procurement lifecycle schema assertions passed.');
