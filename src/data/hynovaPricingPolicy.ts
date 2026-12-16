/** HYNOVA customer and internal pricing policy. Internal costs are never displayed to customers. */
export const HYNOVA_VAT_RATE = 0.16;
export const GOOGLE_BUSINESS_PROFILE = {
  listPrice: 20000, negotiationFloor: 15000, perkAllowed: true,
  note: 'KES 20,000 standard one-off customer price. Sales may negotiate down to KES 15,000 or include it as an explicitly approved quote perk.'
} as const;
export const SERVICE_CATEGORIES = [
  { id:'cctv', label:'CCTV installation', group:'Security systems' },
  { id:'intruder-alarm', label:'Intruder alarm installation', group:'Security systems' },
  { id:'electric-fence', label:'Electric fencing', group:'Perimeter security' },
  { id:'razor-wire', label:'Razor wire installation', group:'Perimeter security' },
  { id:'gate-automation', label:'Automatic gate installation', group:'Access systems' },
  { id:'biometric-access', label:'Biometric access control', group:'Access systems' },
  { id:'video-intercom', label:'Video intercom installation', group:'Access systems' },
  { id:'solar', label:'Solar and backup power systems', group:'Power systems' },
  { id:'network-cabling', label:'Structured network cabling', group:'Connectivity' },
  { id:'google-business', label:'Google Business Profile setup', group:'Online presence' },
  { id:'website-build', label:'Website design and development', group:'Online presence' }
] as const;
export const PLOT_PRESETS = [
  {label:'30 × 60 ft',width:30,depth:60},{label:'30 × 70 ft',width:30,depth:70},{label:'40 × 60 ft',width:40,depth:60},
  {label:'40 × 80 ft',width:40,depth:80},{label:'40 × 100 ft',width:40,depth:100},{label:'50 × 80 ft',width:50,depth:80},
  {label:'50 × 100 ft (commonly called an eighth)',width:50,depth:100},
  {label:'60 × 100 ft',width:60,depth:100},{label:'100 × 100 ft (quarter-acre shorthand)',width:100,depth:100}
] as const;
/** Internal modelling cost baselines (KES/day), not customer prices or guaranteed technician pay. */
export const INTERNAL_TRADE_COST_BASELINES = {
  electrician:2000, solarInstaller:3000, networkTechnician:2200
} as const;
export const HYNOVA_MODELLING_MARGIN = 0.26;
export const INTERNAL_LABOUR_RATES = {
  cctvPerCamera:1000, solarPerSystem:15000, networkPerDrop:1500,
  biometricPerDoor:4500, intercomPerStation:3500, electricFencePer100m:8000,
  gateMotorPerSystem:7500, surveyFee:2500, transportFrom:1000
} as const;
/** Scope-priced remote specialist work. Hourly internal cost is supplied per job and never displayed to customers. */
export function remoteProjectPrice(hours:number, internalHourlyCost:number, marginPct=HYNOVA_MODELLING_MARGIN, thirdPartyCosts=0) {
  const safeHours=Math.max(0,Math.min(1000,Number(hours)||0));
  const safeHourlyCost=Math.max(0,Math.min(1000000,Number(internalHourlyCost)||0));
  const labour=safeHours*safeHourlyCost;
  const margin=labour*Math.max(0,Math.min(2,marginPct));
  const subtotal=labour+margin+Math.max(0,thirdPartyCosts);
  return {hours:safeHours,internalLabour:labour,margin,thirdPartyCosts:Math.max(0,thirdPartyCosts),subtotal,vat:Math.round(subtotal*HYNOVA_VAT_RATE),total:Math.round(subtotal*(1+HYNOVA_VAT_RATE))};
}
