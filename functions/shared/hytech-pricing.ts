export interface TechnicianProjectPricingInput {
  hourlyRateKes:number; approvedHours:number; additionalApprovedHours?:number;
  customerVariationApproved?:boolean; platformMarkupBps:number; minimumPlatformFeeKes:number;
  transportKes?:number; materialsKes?:number; equipmentKes?:number; otherExpensesKes?:number; taxAmountKes?:number;
}
export function calculateTechnicianProjectPricing(input:TechnicianProjectPricingInput) {
  const extra=input.customerVariationApproved?Number(input.additionalApprovedHours||0):0;
  const values=[input.hourlyRateKes,input.approvedHours,extra,input.platformMarkupBps,input.minimumPlatformFeeKes,
    input.transportKes||0,input.materialsKes||0,input.equipmentKes||0,input.otherExpensesKes||0,input.taxAmountKes||0];
  if(values.some(v=>!Number.isFinite(v)||v<0)||input.approvedHours<=0||input.platformMarkupBps>10000) throw new Error('Invalid technician project pricing inputs.');
  const technicianLabourKes=Math.round(input.hourlyRateKes*(input.approvedHours+extra));
  const platformFeeKes=Math.max(Math.round(technicianLabourKes*input.platformMarkupBps/10000),input.minimumPlatformFeeKes);
  const transportKes=input.transportKes||0,materialsKes=input.materialsKes||0,equipmentKes=input.equipmentKes||0,otherExpensesKes=input.otherExpensesKes||0,taxAmountKes=input.taxAmountKes||0;
  return {technicianLabourKes,technicianPayoutKes:technicianLabourKes,platformFeeKes,transportKes,materialsKes,equipmentKes,otherExpensesKes,taxAmountKes,
    customerTotalKes:technicianLabourKes+platformFeeKes+transportKes+materialsKes+equipmentKes+otherExpensesKes+taxAmountKes,platformRevenueKes:platformFeeKes,approvedAdditionalHours:extra};
}
