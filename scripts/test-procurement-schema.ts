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
assert.doesNotMatch(sql, /DROP\s+TABLE/i);
console.log('HYNOVA procurement lifecycle schema assertions passed.');

const supplierDiscovery = readFileSync(new URL('../migrations/0018_supplier_discovery_and_approval.sql', import.meta.url), 'utf8');
assert.match(supplierDiscovery, /CREATE TABLE IF NOT EXISTS hynova_supplier_candidates/);
assert.match(supplierDiscovery, /status TEXT NOT NULL DEFAULT 'DISCOVERED'/);
assert.match(supplierDiscovery, /CREATE TABLE IF NOT EXISTS hynova_supplier_candidate_events/);
assert.doesNotMatch(supplierDiscovery, /DROP\\s+TABLE/i);

const seed = readFileSync(new URL('../migrations/0019_hynova_published_catalogue_seed.sql', import.meta.url), 'utf8');
assert.equal((seed.match(/INSERT INTO hynova_product_catalogue/g) || []).length, 38, 'Only the 38 published workbook catalogue rows should be seeded');
assert.equal((seed.match(/INSERT OR IGNORE INTO hynova_package_catalog/g) || []).length, 67, 'The 67 package rows should be seeded idempotently');
assert.match(seed, /HYNOVA OPS\.xlsx :: Product_Catalog/);
assert.match(seed, /HYNOVA Security and Power Packages\.pdf/);
assert.doesNotMatch(seed, /INSERT INTO hynova_supplier_product_cost_history/i, 'Published prices must not become acquisition costs');
assert.match(seed, /pkg_gbp-setup/);
assert.match(seed, /20000/);
assert.match(seed, /15000/);
assert.doesNotMatch(seed, /DROP\\s+TABLE/i);

const api = readFileSync(new URL('../functions/api/[[path]].ts', import.meta.url), 'utf8');
for (const route of [
  '/api/operations/supplier-candidates', '/api/operations/supplier-cost-verifications',
  '/api/operations/suppliers', '/procurement-requests', '/approvals',
  '/purchase-orders', '/goods-receipts', '/material-dispatches', '/reconcile'
]) assert.ok(api.includes(route), 'Missing procurement route contract: ' + route);
assert.match(api, /Only HYNOVA management may approve a supplier/);
assert.match(api, /Only HYNOVA management may approve purchase orders/);
assert.match(api, /All technical, commercial and funding approvals must be approved before a purchase order can be prepared/);
assert.match(api, /Customer acceptance is required before a procurement request can be created/);
assert.match(api, /paymentVerified:false/);
assert.match(api, /Project cost reconciliation is restricted to HYNOVA management and Finance/);
assert.match(api, /const materialDispatchReceiveMatch=path\.match/);
assert.match(api, /MATERIAL_DISPATCHED/);
assert.match(api, /GOODS_RECEIVED/);

console.log('Supplier approval, published-price provenance, procurement route and audit contracts passed.');

const surveyMigration = readFileSync(new URL('../migrations/0020_site_survey_and_package_quote_gate.sql', import.meta.url), 'utf8');
assert.match(surveyMigration, /ALTER TABLE project_workflows ADD COLUMN selected_package_code/);
assert.match(surveyMigration, /CREATE TABLE IF NOT EXISTS lead_site_surveys/);
assert.match(surveyMigration, /CREATE TABLE IF NOT EXISTS lead_site_survey_events/);
assert.match(surveyMigration, /evidence_json/);
assert.doesNotMatch(surveyMigration, /DROP\\s+TABLE/i);
assert.match(api, /Complete and evidence the site survey before quoting this package/);
assert.match(api, /already includes installation\/labour/);
assert.match(api, /fixed published package price cannot receive a second cost-plus markup/);
assert.match(api, /site-surveys/);
assert.match(api, /package-catalog/);
