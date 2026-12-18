-- Canonical product identity migration. Additive and safe to re-run.
-- The legacy table is preserved. Only identity fields are copied; legacy
-- supplier names, stock claims, supplier costs and recommended retail values
-- are not verified and are deliberately not imported into canonical pricing.
INSERT OR IGNORE INTO hynova_product_catalogue (
  organization_id, sku, product_name, category, unit_of_measure,
  published_price_ex_vat_kes, published_vat_kes, published_price_incl_vat_kes,
  published_price_source, is_active
)
SELECT organization_id, sku, name, category, unit,
  NULL, NULL, NULL, NULL, is_active
FROM hynova_product_cost_catalog;

-- Deterministic event IDs keep the audit import idempotent on re-run.
INSERT OR IGNORE INTO hynova_commercial_catalog_events (
  event_id, organization_id, entity_type, entity_ref, action, actor_user_id, details_json, created_at
)
SELECT 'legacy-catalogue-import:' || organization_id || ':' || sku,
  organization_id, 'PRODUCT', sku, 'IMPORT', NULL,
  '{"source":"hynova_product_cost_catalog","identity_only":true,"supplier_cost_imported":false,"published_price_imported":false,"review_required":true}',
  CURRENT_TIMESTAMP
FROM hynova_product_cost_catalog;
