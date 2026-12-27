export const calculateDepositAmountKes = (quoteTotalKes: number): number => {
  if (!Number.isSafeInteger(quoteTotalKes) || quoteTotalKes <= 0) throw new Error('A positive whole-number quotation total is required.');
  return Math.round(quoteTotalKes * 0.70);
};

export const isDepositVerified = (paidKes: number, requiredKes: number): boolean =>
  Number.isFinite(paidKes) && Number.isFinite(requiredKes) && requiredKes > 0 && paidKes >= requiredKes;

const DEPOSIT_GATED_STAGES = new Set([
  'Procurement','Ready for dispatch','Scheduling','Installation','Testing','Handover','Completed'
]);

export const canAdvanceDeliveryStage = (stage: string, paidKes: number, requiredKes: number): boolean =>
  !DEPOSIT_GATED_STAGES.has(stage) || isDepositVerified(paidKes, requiredKes);

export const canCompleteDeliveryProject = (jobStatus: string, signoffStatus: string | null | undefined): boolean =>
  (jobStatus === 'Handover' || jobStatus === 'Completed') && signoffStatus === 'Signed';

export const warrantyEndDate = (startsAt: string, months: number): string => {
  if (!Number.isInteger(months) || months < 1 || months > 60) throw new Error('Warranty duration must be between 1 and 60 months.');
  const end = new Date(startsAt);
  if (Number.isNaN(end.getTime())) throw new Error('A valid warranty start date is required.');
  end.setUTCMonth(end.getUTCMonth() + months);
  return end.toISOString();
};

export const canAcceptQuoteWorkflow = (
  status: string,
  managementApprovalRequired: number,
  managementApprovedAt: string | null,
  managementApprovedBy: string | null
): boolean => {
  const approvedOrLater = ['QUOTE_APPROVED','CUSTOMER_ACCEPTED','IN_PROGRESS','AWAITING_CUSTOMER_CONFIRMATION','COMPLETED'].includes(status);
  return approvedOrLater && (managementApprovalRequired !== 1 || Boolean(managementApprovedAt && managementApprovedBy));
};
