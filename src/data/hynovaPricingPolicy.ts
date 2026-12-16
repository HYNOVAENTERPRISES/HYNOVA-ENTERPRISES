/** HYNOVA customer and internal pricing policy. Internal costs are never displayed to customers. */
export const HYNOVA_VAT_RATE = 0.16;
export const REMOTE_SPECIALIST_RATES = {
  Standard: 2500, Advanced: null, Senior: null, Expert: null
} as const;
export const GOOGLE_BUSINESS_PROFILE = {
  listPrice: 20000, negotiationFloor: 15000, perkAllowed: true,
  note: 'KES 20,000 standard one-off customer price. Sales may negotiate down to KES 15,000 or include it as an explicitly approved quote perk.'
} as const;
export const SERVICE_CATEGORIES = [
  { id:'cctv-security', label:'CCTV, alarms & security systems', group:'Security' },
  { id:'electric-fencing', label:'Electric fencing & razor wire', group:'Security' },
  { id:'gate-automation', label:'Automatic gates, motors & barriers', group:'Security' },
  { id:'access-control', label:'Biometric access, locks & attendance', group:'Security' },
  { id:'intercom', label:'Video/audio intercoms & door entry', group:'Security' },
  { id:'fire-safety', label:'Fire alarms, smoke detection & safety systems', group:'Security' },
  { id:'solar-power', label:'Solar, inverters, batteries & backup power', group:'Electrical & Power' },
  { id:'electrical', label:'Electrical installation, wiring & repairs', group:'Electrical & Power' },
  { id:'generators-ups', label:'Generators, UPS & power conditioning', group:'Electrical & Power' },
  { id:'networking', label:'Wi-Fi, routers, LAN & structured cabling', group:'ICT & Connectivity' },
  { id:'fibre', label:'Fibre optic installation, splicing & testing', group:'ICT & Connectivity' },
  { id:'wireless-radio', label:'Point-to-point wireless links & radio systems', group:'ICT & Connectivity' },
  { id:'web-digital', label:'Websites, Google Business, SEO & digital marketing', group:'Digital & Remote' },
  { id:'software', label:'Software, cloud platforms & business systems', group:'Digital & Remote' },
  { id:'smart-home', label:'Smart home, automation & IoT', group:'ICT & Automation' },
  { id:'plumbing', label:'Plumbing, water pumps & tank systems', group:'Building & Property' },
  { id:'hvac', label:'Air conditioning, refrigeration & ventilation', group:'Building & Property' },
  { id:'appliance-repair', label:'Electrical appliance installation & repair', group:'Repairs & Maintenance' },
  { id:'tv-satellite', label:'TV mounting, satellite & audio visual', group:'ICT & Entertainment' },
  { id:'vehicle-tech', label:'Vehicle tracking, alarms & fleet electronics', group:'Automotive' },
  { id:'maintenance', label:'Preventive maintenance, troubleshooting & repairs', group:'Repairs & Maintenance' }
] as const;
export const PLOT_PRESETS = [
  {label:'30 × 60 ft',width:30,depth:60},{label:'30 × 70 ft',width:30,depth:70},{label:'40 × 60 ft',width:40,depth:60},
  {label:'40 × 80 ft',width:40,depth:80},{label:'40 × 100 ft',width:40,depth:100},{label:'50 × 80 ft',width:50,depth:80},
  {label:'50 × 100 ft (commonly called an eighth)',width:50,depth:100},
  {label:'60 × 100 ft',width:60,depth:100},{label:'100 × 100 ft (quarter-acre shorthand)',width:100,depth:100}
] as const;
/** Internal modelling cost baselines (KES/day), not customer prices or guaranteed technician pay. */
export const INTERNAL_TRADE_COST_BASELINES = {
  electrician:2000, plumber:1800, solarInstaller:3000
} as const;
export const HYNOVA_MODELLING_MARGIN = 0.26;
export const INTERNAL_LABOUR_RATES = {
  cctvPerCamera:1000, solarPerSystem:15000, networkPerDrop:1500,
  biometricPerDoor:4500, intercomPerStation:3500, electricFencePer100m:8000,
  gateMotorPerSystem:7500, surveyFee:2500, transportFrom:1000
} as const;
export function remoteProjectPrice(hours:number, level:keyof typeof REMOTE_SPECIALIST_RATES='Standard', marginPct=HYNOVA_MODELLING_MARGIN, thirdPartyCosts=0) {
  const safeHours=Math.max(0,Math.min(1000,Number(hours)||0));
  const configuredRate=REMOTE_SPECIALIST_RATES[level] ?? REMOTE_SPECIALIST_RATES.Standard;
  const labour=safeHours*configuredRate;
  const margin=labour* Math.max(0,Math.min(2,marginPct));
  const subtotal=labour+margin+Math.max(0,thirdPartyCosts);
  return {hours:safeHours,level,rate:configuredRate,internalLabour:labour,margin,thirdPartyCosts:Math.max(0,thirdPartyCosts),subtotal,vat:Math.round(subtotal*HYNOVA_VAT_RATE),total:Math.round(subtotal*(1+HYNOVA_VAT_RATE))};
}
