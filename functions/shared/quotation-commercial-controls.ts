export const HYNOVA_COST_MARKUP_BPS = 2500;
export const HYNOVA_DEPOSIT_PERCENT = 70;
export const HYNOVA_BALANCE_PERCENT = 30;
export const HYNOVA_VAT_BPS = 1600;
// A 25% markup on cost produces a 20% contribution margin on selling price.
export const HYNOVA_MINIMUM_CONTRIBUTION_MARGIN_BPS = 2000;
export const BOM_COST_MAX_AGE_DAYS = 30;

export interface BillOfMaterialsLine {
  sku: string;
  name: string;
  category: string;
  supplier: string;
  quantity: number;
  unitCostKes: number;
  costVerifiedAt: string;
  costSource: 'supplier_quote' | 'approved_catalogue';
  supplierQuoteRef?: string;
}

export interface BillOfMaterialsAssessment {
  lines: BillOfMaterialsLine[];
  completenessConfirmed: boolean;
  noMaterialsRequired?: boolean;
  noMaterialsReason?: string;
  assessedAt?: string;
}

export interface CommercialAssessmentInput {
  sellingSubtotalKes: number;
  directCostKes: number;
  pricingMode?: 'cost_plus' | 'published_fixed';
  upfrontCostKes: number;
  vatBps?: number;
  depositPercent?: number;
  minimumContributionMarginBps?: number;
  riskFlags?: { pricingUncertain?: boolean; technicalRiskUnresolved?: boolean; unusualExpenditureRequired?: boolean; pricingUncertaintyNotes?: string; technicalRiskNotes?: string; unusualExpenditureNotes?: string };
  bom: BillOfMaterialsAssessment;
  now?: Date;
}

export interface CommercialAssessment {
  bomValid: boolean;
  bomCostKes: number;
  bomIssues: string[];
  contributionKes: number;
  contributionMarginBps: number;
  pricingMode: 'cost_plus' | 'published_fixed';
  recommendedSubtotalKes: number;
  depositRequiredKes: number;
  balanceDueKes: number;
  upfrontCostKes: number;
  depositCoversUpfrontCosts: boolean;
  managementApprovalRequired: boolean;
  riskFlags: NonNullable<CommercialAssessmentInput['riskFlags']>;
  approvalReasons: string[];
}

const isMoney = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

export function calculateCostPlusPrice(directCostKes: number, markupBps = HYNOVA_COST_MARKUP_BPS) {
  if (!isMoney(directCostKes) || !Number.isInteger(markupBps) || markupBps < 0 || markupBps > 10000) {
    throw new Error('Invalid direct cost or markup.');
  }
  const markupKes = Math.round(directCostKes * markupBps / 10000);
  const subtotalKes = directCostKes + markupKes;
  const vatKes = Math.round(subtotalKes * HYNOVA_VAT_BPS / 10000);
  return { directCostKes, markupBps, markupKes, subtotalKes, vatKes, totalKes: subtotalKes + vatKes };
}

export function validateBillOfMaterials(bom: BillOfMaterialsAssessment, now = new Date()) {
  const issues: string[] = [];
  if (!bom || typeof bom !== 'object') return { valid: false, bomCostKes: 0, issues: ['BOM assessment is missing.'] };
  if (bom.completenessConfirmed !== true) issues.push('A responsible staff member has not confirmed that the BOM is complete.');
  const lines = Array.isArray(bom.lines) ? bom.lines : [];
  if (bom.noMaterialsRequired === true) {
    if (lines.length) issues.push('A no-materials declaration cannot contain BOM lines.');
    if (typeof bom.noMaterialsReason !== 'string' || !bom.noMaterialsReason.trim()) issues.push('Explain why no materials are required.');
  } else if (!lines.length) {
    issues.push('Add every required material/equipment item or explicitly confirm that no materials are required.');
  }
  let bomCostKes = 0;
  lines.forEach((line, index) => {
    const prefix = `BOM line ${index + 1}`;
    if (!line || typeof line !== 'object') { issues.push(`${prefix}: item record is invalid.`); return; }
    if (typeof line.sku !== 'string' || !line.sku.trim()) issues.push(`${prefix}: catalogue SKU is missing.`);
    if (typeof line.name !== 'string' || !line.name.trim()) issues.push(`${prefix}: item name is missing.`);
    if (typeof line.category !== 'string' || !line.category.trim()) issues.push(`${prefix}: category is missing.`);
    if (typeof line.supplier !== 'string' || !line.supplier.trim()) issues.push(`${prefix}: supplier is missing.`);
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) issues.push(`${prefix}: quantity must be greater than zero.`);
    if (!isMoney(line.unitCostKes)) issues.push(`${prefix}: verified unit cost is invalid.`);
    if (!line.costSource || !['supplier_quote', 'approved_catalogue'].includes(line.costSource)) issues.push(`${prefix}: cost source is not approved.`);
    if (line.costSource === 'supplier_quote' && (typeof line.supplierQuoteRef !== 'string' || !line.supplierQuoteRef.trim())) issues.push(`${prefix}: supplier quotation reference is required.`);
    const verified = Date.parse(line.costVerifiedAt || '');
    const verifiedDate = Number.isFinite(verified) ? new Date(verified) : null;
    const verifiedDay = verifiedDate ? Date.UTC(verifiedDate.getUTCFullYear(),verifiedDate.getUTCMonth(),verifiedDate.getUTCDate()) : NaN;
    const todayDay = Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
    if (!Number.isFinite(verifiedDay) || verifiedDay > todayDay || todayDay - verifiedDay > BOM_COST_MAX_AGE_DAYS * 86400000) {
      issues.push(`${prefix}: cost verification is missing, future-dated or older than ${BOM_COST_MAX_AGE_DAYS} days.`);
    }
    if (Number.isFinite(line.quantity) && line.quantity > 0 && isMoney(line.unitCostKes)) {
      const lineCost = Math.round(line.quantity * line.unitCostKes);
      if (!Number.isSafeInteger(lineCost) || !Number.isSafeInteger(bomCostKes + lineCost)) issues.push(`${prefix}: extended cost exceeds safe limits.`);
      else bomCostKes += lineCost;
    }
  });
  return { valid: issues.length === 0, bomCostKes, issues };
}

export function assessQuotationCommercials(input: CommercialAssessmentInput): CommercialAssessment {
  const now = input.now || new Date();
  const bom = validateBillOfMaterials(input.bom, now);
  const depositPercent = input.depositPercent ?? HYNOVA_DEPOSIT_PERCENT;
  const vatBps = input.vatBps ?? HYNOVA_VAT_BPS;
  const minimumMargin = input.minimumContributionMarginBps ?? HYNOVA_MINIMUM_CONTRIBUTION_MARGIN_BPS;
  if (!isMoney(input.sellingSubtotalKes) || !isMoney(input.directCostKes) || !isMoney(input.upfrontCostKes)
    || (input.sellingSubtotalKes > 0 && input.directCostKes === 0)
    || !Number.isInteger(depositPercent) || depositPercent < 1 || depositPercent > 99
    || !Number.isInteger(vatBps) || vatBps < 0 || vatBps > 10000
    || !Number.isInteger(minimumMargin) || minimumMargin < 0 || minimumMargin > 10000) {
    throw new Error('Invalid quotation commercial assessment inputs.');
  }
  const pricingMode = input.pricingMode ?? 'cost_plus';
  if (pricingMode !== 'cost_plus' && pricingMode !== 'published_fixed') throw new Error('Invalid quotation pricing mode.');
  const recommendedSubtotalKes = pricingMode === 'cost_plus'
    ? input.directCostKes + Math.round(input.directCostKes * HYNOVA_COST_MARKUP_BPS / 10000)
    : input.sellingSubtotalKes;
  const contributionKes = input.sellingSubtotalKes - input.directCostKes;
  const contributionMarginBps = input.sellingSubtotalKes > 0
    ? Math.floor(contributionKes * 10000 / input.sellingSubtotalKes) : -10000;
  const totalIncludingVatKes = input.sellingSubtotalKes + Math.round(input.sellingSubtotalKes * vatBps / 10000);
  const depositRequiredKes = Math.round(totalIncludingVatKes * depositPercent / 100);
  const balanceDueKes = totalIncludingVatKes - depositRequiredKes;
  const depositCoversUpfrontCosts = depositRequiredKes >= input.upfrontCostKes;
  const riskFlags = input.riskFlags || {};
  const approvalReasons = [...bom.issues];
  if (riskFlags.pricingUncertain) {
    if (typeof riskFlags.pricingUncertaintyNotes !== 'string' || riskFlags.pricingUncertaintyNotes.trim().length < 8) throw new Error('Explain the pricing uncertainty in at least 8 characters.');
    approvalReasons.push('Pricing uncertainty requires management approval: '+riskFlags.pricingUncertaintyNotes.trim());
  }
  if (riskFlags.technicalRiskUnresolved) {
    if (typeof riskFlags.technicalRiskNotes !== 'string' || riskFlags.technicalRiskNotes.trim().length < 8) throw new Error('Describe the unresolved technical risk in at least 8 characters.');
    approvalReasons.push('Unresolved technical risk requires management approval: '+riskFlags.technicalRiskNotes.trim());
  }
  if (riskFlags.unusualExpenditureRequired) {
    if (typeof riskFlags.unusualExpenditureNotes !== 'string' || riskFlags.unusualExpenditureNotes.trim().length < 8) throw new Error('Describe the unusual expenditure in at least 8 characters.');
    approvalReasons.push('Unusual expenditure requires management approval: '+riskFlags.unusualExpenditureNotes.trim());
  }
  if (contributionKes < 0) approvalReasons.push('The quotation is loss-making.');
  if (contributionMarginBps < minimumMargin) approvalReasons.push(`Contribution margin is below the approved ${minimumMargin / 100}% minimum.`);
  if (!depositCoversUpfrontCosts) approvalReasons.push('The 70% deposit does not cover the verified upfront cash requirement.');
  return {
    bomValid: bom.valid, bomCostKes: bom.bomCostKes, bomIssues: bom.issues,
    contributionKes, contributionMarginBps, pricingMode, recommendedSubtotalKes, depositRequiredKes, balanceDueKes,
    upfrontCostKes: input.upfrontCostKes, depositCoversUpfrontCosts,
    managementApprovalRequired: approvalReasons.length > 0, riskFlags, approvalReasons
  };
}
