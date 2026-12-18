import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  assessQuotationCommercials, calculateCostPlusPrice, HYNOVA_COST_MARKUP_BPS,
  HYNOVA_DEPOSIT_PERCENT, HYNOVA_BALANCE_PERCENT, HYNOVA_MINIMUM_CONTRIBUTION_MARGIN_BPS
} from '../functions/shared/quotation-commercial-controls';
import { remoteProjectPrice, HYNOVA_MODELLING_MARGIN } from '../src/data/hynovaPricingPolicy';

const now = new Date('2026-12-18T12:00:00.000Z');
const bom = {
  completenessConfirmed: true,
  lines: [{
    sku: 'CAM-001', name: 'IP camera', category: 'CCTV', supplier: 'Approved supplier',
    quantity: 4, unitCostKes: 5000, costVerifiedAt: '2026-12-10T10:00:00.000Z',
    costSource: 'supplier_quote' as const, supplierQuoteRef: 'SUP-Q-2026-12-10-001'
  }]
};
const price = calculateCostPlusPrice(100000);
assert.equal(price.markupBps, 2500);
assert.equal(price.markupKes, 25000);
assert.equal(price.subtotalKes, 125000);
assert.equal(price.vatKes, 20000);
assert.equal(price.totalKes, 145000);
assert.equal(HYNOVA_DEPOSIT_PERCENT, 70);
assert.equal(HYNOVA_BALANCE_PERCENT, 30);
assert.equal(HYNOVA_MINIMUM_CONTRIBUTION_MARGIN_BPS, 2000);
assert.equal(HYNOVA_MODELLING_MARGIN, 0.25);
const remotePrice = remoteProjectPrice(2, 2500, HYNOVA_MODELLING_MARGIN, 1000);
assert.equal(remotePrice.directCost, 6000);
assert.equal(remotePrice.margin, 1500);
assert.equal(remotePrice.subtotal, 7500);

const healthy = assessQuotationCommercials({
  sellingSubtotalKes: 125000, directCostKes: 100000, upfrontCostKes: 80000, bom, now
});
assert.equal(healthy.managementApprovalRequired, false);
assert.equal(healthy.pricingMode, 'cost_plus');
assert.equal(healthy.recommendedSubtotalKes, 125000);
assert.equal(healthy.depositRequiredKes, 101500);
assert.equal(healthy.balanceDueKes, 43500);
assert.equal(healthy.depositCoversUpfrontCosts, true);

const publishedPrice = assessQuotationCommercials({
  sellingSubtotalKes: 120000, directCostKes: 100000, upfrontCostKes: 70000,
  bom, pricingMode: 'published_fixed', now
});
assert.equal(publishedPrice.pricingMode, 'published_fixed');
assert.equal(publishedPrice.recommendedSubtotalKes, 120000);

const lowContribution = assessQuotationCommercials({
  sellingSubtotalKes: 110000, directCostKes: 100000, upfrontCostKes: 70000, bom, now
});
assert.equal(lowContribution.managementApprovalRequired, true);
assert.ok(lowContribution.approvalReasons.some(x => x.includes('Contribution margin')));

const unresolvedRisk = assessQuotationCommercials({
  sellingSubtotalKes: 125000, directCostKes: 100000, upfrontCostKes: 80000, bom, now,
  riskFlags: { pricingUncertain: true, pricingUncertaintyNotes: 'Supplier price confirmation pending.' }
});
assert.equal(unresolvedRisk.managementApprovalRequired, true);
assert.ok(unresolvedRisk.approvalReasons.some(x => x.includes('Pricing uncertainty')));
assert.throws(() => assessQuotationCommercials({
  sellingSubtotalKes: 125000, directCostKes: 100000, upfrontCostKes: 80000, bom, now,
  riskFlags: { technicalRiskUnresolved: true, technicalRiskNotes: '' }
}), /unresolved technical risk/);

const insufficientDeposit = assessQuotationCommercials({
  sellingSubtotalKes: 100000, directCostKes: 80000, upfrontCostKes: 90000, bom, now
});
assert.equal(insufficientDeposit.depositCoversUpfrontCosts, false);
assert.equal(insufficientDeposit.managementApprovalRequired, true);

assert.throws(() => assessQuotationCommercials({
  sellingSubtotalKes: 10000, directCostKes: 0, upfrontCostKes: 0, bom, now
}), /Invalid quotation commercial assessment inputs/);

const incompleteBom = assessQuotationCommercials({
  sellingSubtotalKes: 125000, directCostKes: 100000, upfrontCostKes: 80000,
  bom: { completenessConfirmed: false, lines: [] }, now
});
assert.equal(incompleteBom.bomValid, false);
assert.equal(incompleteBom.managementApprovalRequired, true);

const missingSupplierQuoteRef = assessQuotationCommercials({
  sellingSubtotalKes: 125000, directCostKes: 100000, upfrontCostKes: 80000,
  bom: { completenessConfirmed: true, lines: [{...bom.lines[0], supplierQuoteRef: ''}] }, now
});
assert.equal(missingSupplierQuoteRef.bomValid, false);

const exactlyThirtyDaysOld = assessQuotationCommercials({
  sellingSubtotalKes: 125000, directCostKes: 100000, upfrontCostKes: 80000,
  bom: { completenessConfirmed: true, lines: [{...bom.lines[0], costVerifiedAt:'2026-11-18T00:00:00.000Z'}] }, now
});
assert.equal(exactlyThirtyDaysOld.bomValid, true);

const staleBom = assessQuotationCommercials({
  sellingSubtotalKes: 125000, directCostKes: 100000, upfrontCostKes: 80000,
  bom: { completenessConfirmed: true, lines: [{...bom.lines[0], costVerifiedAt:'2026-10-01T00:00:00.000Z'}] }, now
});
assert.equal(staleBom.managementApprovalRequired, true);
const migration = readFileSync(new URL('../migrations/0012_quotation_commercial_controls.sql', import.meta.url), 'utf8');
for (const required of ['bom_json', 'pricing_mode', 'recommended_subtotal_kes', 'direct_cost_kes', 'upfront_cost_kes', 'contribution_margin_bps', 'deposit_required_kes', 'management_approval_required', 'hynova_product_cost_catalog', 'hynova_product_cost_catalog_events', 'quote_version', 'project_quote_versions', 'commercial_risk_flags_json']) {
  assert.ok(migration.includes(required), `Commercial migration must include ${required}`);
}
assert.ok(!/DROP\s+TABLE/i.test(migration), 'Commercial migration must be additive');
const approvedRatesMigration = readFileSync(new URL('../migrations/0014_approved_technician_hourly_rates.sql', import.meta.url), 'utf8');
assert.match(approvedRatesMigration, /associate_hourly_kes\s*=\s*450/);
assert.match(approvedRatesMigration, /professional_hourly_kes\s*=\s*650/);
assert.match(approvedRatesMigration, /specialist_hourly_kes\s*=\s*850/);
assert.ok(!approvedRatesMigration.includes('platform_markup_bps'), 'Approved hourly-rate migration must not change the separate technician-network platform fee.');
const api = readFileSync(new URL('../functions/api/[[path]].ts', import.meta.url), 'utf8');
assert.match(api, /HYNOVA staff authorization is required to prepare a quotation draft/);
assert.match(api, /70% deposit on quotation acceptance; 30% balance on completion and sign-off/);
assert.match(api, /grandTotalKES: total, status: 'Draft'/);
console.log('HYNOVA quotation commercial controls and migration checks passed.');
