/** HYNOVA customer and internal pricing policy. Amounts are KES, before VAT unless stated. */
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
  { id:'welding', label:'Welding, fabrication, grills & metalwork', group:'Building & Property' },
  { id:'carpentry', label:'Carpentry, cabinetry, doors & fittings', group:'Building & Property' },
  { id:'masonry', label:'Masonry, tiling, plastering & concrete works', group:'Building & Property' },
  { id:'painting', label:'Painting, waterproofing & finishing', group:'Building & Property' },
  { id:'roofing', label:'Roofing, gutters & rainwater systems', group:'Building & Property' },
  { id:'appliance-repair', label:'Electrical appliance installation & repair', group:'Repairs & Maintenance' },
  { id:'tv-satellite', label:'TV mounting, satellite & audio visual', group:'ICT & Entertainment' },
  { id:'vehicle-tech', label:'Vehicle tracking, alarms & fleet electronics', group:'Automotive' },
  { id:'maintenance', label:'Preventive maintenance, troubleshooting & repairs', group:'Repairs & Maintenance' },
  { id:'other', label:'Other technical or specialist work', group:'Other' }
] as const;
export const PLOT_PRESETS = [
  {label:'30 × 60 ft',width:30,depth:60},{label:'30 × 70 ft',width:30,depth:70},{label:'40 × 60 ft',width:40,depth:60},
  {label:'40 × 80 ft',width:40,depth:80},{label:'40 × 100 ft',width:40,depth:100},{label:'50 × 80 ft',width:50,depth:80},
  {label:'50 × 100 ft (commonly called an eighth)',width:50,depth:100},
  {label:'60 × 100 ft',width:60,depth:100},{label:'100 × 100 ft (quarter-acre shorthand)',width:100,depth:100}
] as const;
export const FIELD_LABOUR_MARKET_GUIDES = {\n  electrician:{low:1950,high:7800,unit:'day'}, plumber:{low:800,high:3200,unit:'day'}, carpenter:{low:500,high:2500,unit:'item'},\n  mason:{low:500,high:1500,unit:'day'}, painter:{low:1500,high:6000,unit:'day'}, welder:{low:800,high:3200,unit:'day'},\n  tiler:{low:1800,high:3000,unit:'day'}, solarInstaller:{low:2500,high:4000,unit:'day'}\n} as const;\nexport const INTERNAL_LABOUR_RATES = {
  cctvPerCamera:1000, solarPerSystem:15000, networkPerDrop:1500,
  biometricPerDoor:4500, intercomPerStation:3500, electricFencePer100m:8000,
  gateMotorPerSystem:7500, surveyFee:2500, transportFrom:1000
} as const;
export function remoteProjectPrice(hours:number, level:keyof typeof REMOTE_SPECIALIST_RATES='Standard', marginPct=0.25, thirdPartyCosts=0) {
  const safeHours=Math.max(0,Math.min(1000,Number(hours)||0));
  const configuredRate=REMOTE_SPECIALIST_RATES[level] ?? REMOTE_SPECIALIST_RATES.Standard;\n  const labour=safeHours*configuredRate;
  const margin=labour* Math.max(0,Math.min(2,marginPct));
  const subtotal=labour+margin+Math.max(0,thirdPartyCosts);
  return {hours:safeHours,level,rate:configuredRate,internalLabour:labour,margin,thirdPartyCosts:Math.max(0,thirdPartyCosts),subtotal,vat:Math.round(subtotal*HYNOVA_VAT_RATE),total:Math.round(subtotal*(1+HYNOVA_VAT_RATE))};
}
