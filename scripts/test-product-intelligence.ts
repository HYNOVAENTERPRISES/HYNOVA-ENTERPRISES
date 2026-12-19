import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../migrations/0021_product_market_intelligence.sql', import.meta.url), 'utf8');
for (const table of [
  'hynova_intelligence_sources',
  'hynova_product_model_mappings',
  'hynova_product_facts',
  'hynova_market_price_observations',
  'hynova_product_compatibility_rules',
  'hynova_bom_templates',
  'hynova_bom_template_lines',
  'hynova_product_intelligence_events',
  'hynova_product_research_sessions'
]) assert.match(migration, new RegExp('CREATE TABLE IF NOT EXISTS ' + table + '\\b'));
assert.doesNotMatch(migration, /DROP\\s+TABLE/i, 'Intelligence migration must be additive');
assert.match(migration, /status TEXT NOT NULL DEFAULT 'RESEARCH_ESTIMATE'/);
assert.match(migration, /verification_status IN \\('SOURCE_CLAIM','TECHNICALLY_REVIEWED','HYNOVA_APPROVED','REJECTED'\\)/);
assert.match(migration, /mapping_status TEXT NOT NULL DEFAULT 'CANDIDATE'/);
assert.match(migration, /'HYN-SKU-0005','Hikvision','DS-7104NI-Q1\\/4P\\/M'/);
assert.match(migration, /'mkt_ds7104_novatech_20261219'[\\s\\S]*?'RESEARCH_ESTIMATE'/);
assert.doesNotMatch(migration, /INSERT INTO hynova_supplier_product_cost_history/i, 'Public listing research must not be written as approved cost');
assert.match(migration, /'DRAFT','\\[.*Confirm HYN-SKU-0005 maps to the exact model variant/s);

const api = readFileSync(new URL('../functions/api/[[path]].ts', import.meta.url), 'utf8');
for (const route of [
  '/api/operations/product-intelligence/research',
  '/api/operations/product-intelligence/sources',
  '/api/operations/product-intelligence/facts',
  '/api/operations/product-intelligence/market-prices',
  '/api/operations/product-intelligence/compatibility-rules',
  '/api/operations/product-intelligence/bom-templates'
]) assert.ok(api.includes(route), 'Missing product intelligence route: ' + route);
assert.match(api, /Google Search grounding/);
assert.match(api, /AI_GROUNDED_UNREVIEWED/);
assert.match(api, /RESEARCH_ESTIMATE/);
assert.match(api, /supplierQuote:false,approvedAcquisitionCost:false/);
assert.match(api, /Customer answers are limited to technically reviewed\/approved facts/);
assert.match(api, /Management-only market estimates/);
assert.match(api, /supplier-cost records are never passed into the AI context/i);
assert.match(api, /Only HYNOVA management and technical operations/);
assert.match(api, /All required BOM dependencies must be mapped/);
assert.match(api, /unresolved_items_json/);
console.log('Product intelligence provenance, draft BOM, market-price separation, and route contracts passed.');
