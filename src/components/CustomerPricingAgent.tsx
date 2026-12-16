import React, { useMemo, useState } from 'react';
import { GOOGLE_BUSINESS_PROFILE, HYNOVA_VAT_RATE, HYNOVA_MODELLING_MARGIN, INTERNAL_TRADE_COST_BASELINES, PLOT_PRESETS } from '../data/hynovaPricingPolicy';

type Props = { service: string; onQuote: (summary: string) => void };
const VAT = HYNOVA_VAT_RATE;
const money = (n: number) => new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 }).format(n);
const cctv: Record<string, Record<number, number>> = {
  analog: {4:29000,6:44500,8:52000,10:67000,12:74500,14:86000,16:106500},
  analogColor: {4:33000,6:50500,8:60000,10:77000,12:86500,14:100000,16:122500},
  ip2: {4:76880,6:87320,8:97260,10:107700,12:117640,14:133080,16:156020},
  ip4: {4:88480,6:104720,8:120460,10:136700,12:152440,14:173680,16:202420},
  ipColor: {4:97680,6:118520,8:138860,10:159700,12:180040,14:205880,16:239220}
};
const packageNames: Record<string,string> = { analog:'Analog Smart Hybrid Light', analogColor:'Analog ColorVu with audio', ip2:'IP 2MP', ip4:'IP 4MP Smart', ipColor:'IP 4MP ColorVu' };

export const CustomerPricingAgent: React.FC<Props> = ({ service, onQuote }) => {
  const [kind,setKind]=useState(''); const [count,setCount]=useState(8); const [property,setProperty]=useState('Home / bungalow'); const [cameraPackage,setCameraPackage]=useState('analog');
  const [coil,setCoil]=useState('730'); const [perimeter,setPerimeter]=useState('combined');
  const [intercom,setIntercom]=useState('home'); const [units,setUnits]=useState(10);
  const [solar,setSolar]=useState('home'); const [difficult,setDifficult]=useState(false);
  const [transport,setTransport]=useState(false);
  const [plotSize,setPlotSize]=useState('50 × 100 ft (commonly called an eighth)'); const [customWidth,setCustomWidth]=useState(50); const [customDepth,setCustomDepth]=useState(100);
  const [workDays]=useState(1); const [addWebsite,setAddWebsite]=useState(false); const [addGoogleProfile,setAddGoogleProfile]=useState(false);
  const result=useMemo(()=>{
    let label='',base=0,notes:string[]=[];
    if(service==='CCTV & security' || service.toLowerCase().includes('cctv') || service.toLowerCase().includes('security') || service.toLowerCase().includes('fenc')){
      if(kind==='cctv'){
        const actualKey=cameraPackage;
        base=cctv[actualKey][count]||0; label=`${count}-camera ${packageNames[actualKey]} package`;
        notes.push('Includes equipment, cabling, installation and labour as stated in the HYNOVA package guide.');
        if(difficult){base+=count*500;notes.push('Difficult-site allowance: KES 500 per camera.');}
        if(count===16 && actualKey.startsWith('ip')) notes.push('4TB storage included in the 16-camera tier.');
      } else if(kind==='razor'||kind==='fence'||kind==='combined'){
        const preset=PLOT_PRESETS.find(p=>p.label===plotSize); const width=preset?.width||customWidth; const depth=preset?.depth||customDepth; const perimeterFeet=2*(width+depth); const perimeterMetres=perimeterFeet*0.3048;
        const idx=['450','730','900'].indexOf(coil); const table:any={razor:[[31500,38500,49000],[42000,52000,67000]],fence:[[82000],[95000]],combined:[[113500,120500,131000],[137000,147000,162000]]};
        const p200=table[kind][0][kind==='fence'?0:idx]; const p300=table[kind][1][kind==='fence'?0:idx]; base=Math.round(p200+(perimeterFeet-200)*(p300-p200)/100);
        notes.push('Dimensions '+width+' × '+depth+' ft; approximate boundary '+Math.round(perimeterMetres)+' m. Published 40×60 and 50×100 prices are linearly scaled for planning; survey confirms exact quantities and price.');
        label=kind==='razor'?'Razor wire only':kind==='fence'?'Electric fence only':'Razor wire and electric fence';
        notes.push('Perimeter pricing is subject to site survey; brackets, supports and binding wire for razor-only installations are quoted after survey.');
      } else { label='CCTV and security assessment'; notes.push('Choose a CCTV or perimeter option to calculate a published package price.'); }
    } else if(service.toLowerCase().includes('gate') && kind==='gateMotor') { base=90000; label='Standard residential sliding gate automation (market benchmark)'; notes.push('Competitive planning benchmark KES 60,000–150,000 installed depending on motor capacity, gate weight, safety accessories and civil works; KES 90,000 midpoint shown for planning only. Final price follows site survey and equipment selection.');
    } else if((service==='Gates & access control' || service.toLowerCase().includes('intercom')) && kind==='intercom'){
      const prices:any={home:21000,office:27000,apartment:82000,multi:221500,institution:97500};
      base=intercom==='multi'?66500+15500*units:prices[intercom]; label=`Video intercom — ${intercom==='multi'?units+' apartment units':intercom}`;
      notes.push('Electric gate locks are quoted separately. Apartment shared equipment plus KES 15,500 per unit, up to 15 units.');
    } else if(service==='Solar & backup power' || service.toLowerCase().includes('solar') || service.toLowerCase().includes('backup power')){
      const prices:any={essential:35000,home:331000,large:378000};
      base=prices[solar]||0; label=`Solar power — ${solar==='essential'?'Essential backup':solar}`;
      notes.push('Includes equipment and labour; transport is quoted separately. Final system size is confirmed after appliance/load assessment.');
    } else if(service==='Google Business Profile setup') {
      base=GOOGLE_BUSINESS_PROFILE.listPrice;label='Google Business Profile setup';notes.push(GOOGLE_BUSINESS_PROFILE.note);
    } else if(service==='Website design and development') {
      label='Website design and development — scope assessment';notes.push('Website pricing and delivery are confirmed after agreeing the required pages, features, content and integrations.');
    } else {
      const lower=service.toLowerCase(); const skill=lower.includes('plumb')?'plumber':lower.includes('electrical')?'electrician':null;
      if(skill){const internalDayCost=INTERNAL_TRADE_COST_BASELINES[skill];base=Math.round(internalDayCost*workDays*(1+HYNOVA_MODELLING_MARGIN));label=service+' — estimated service price';notes.push('Planning estimate for a straightforward one-day visit. Materials, parts, access equipment, transport and complex work are assessed separately; HYNOVA confirms the fixed scope after review.');}
      else {
      label='Manual technical assessment'; notes.push('No approved HYNOVA package or reliable market unit rate is configured for this category yet. HYNOVA will prepare a scoped quotation without adding unrelated services.');
      }
    }
    const addonWebsite=service==='Google Business Profile setup' && addWebsite;
    const addonGoogle=service==='Website design and development' && addGoogleProfile;
    if(addonWebsite) notes.push('Website design and development added as an optional add-on; HYNOVA will scope and price it separately.');
    if(addonGoogle){base+=GOOGLE_BUSINESS_PROFILE.listPrice;label='Website design and development + Google Business Profile setup';notes.push('Google Business Profile add-on: KES 20,000 before VAT.');}
    const transportCost=transport?1000:0;
    const subtotal=base+transportCost;
    const delivery = service.toLowerCase().includes('cctv') ? '1–2 working days' : service.toLowerCase().includes('fenc') || service.toLowerCase().includes('razor') ? '2–4 working days' : service.toLowerCase().includes('solar') ? '2–3 working days' : service.toLowerCase().includes('intercom') || service.toLowerCase().includes('gate') || service.toLowerCase().includes('biometric') ? '1–2 working days' : service.toLowerCase().includes('website') || service.toLowerCase().includes('google business') ? 'Confirmed after scope review' : service.toLowerCase().includes('network') ? '1–3 working days after site assessment' : 'Confirmed after scope review';
    const vat=Math.round(subtotal*VAT);
    const total=subtotal+vat;
    return {label,base,transportCost,subtotal,vat,total,delivery,notes};
  },[service,kind,count,property,cameraPackage,coil,perimeter,intercom,units,solar,difficult,transport,plotSize,customWidth,customDepth,addWebsite,addGoogleProfile,workDays ]);
  const supported = ((service==='CCTV & security' || service.toLowerCase().includes('cctv') || service.toLowerCase().includes('security') || service.toLowerCase().includes('fenc')) && ['cctv','razor','fence','combined'].includes(kind)) || ((service==='Gates & access control' || service.toLowerCase().includes('intercom')) && kind==='intercom') || (service.toLowerCase().includes('gate') && kind==='gateMotor') || ((service==='Solar & backup power' || service.toLowerCase().includes('solar') || service.toLowerCase().includes('backup power')) && Boolean(solar)) || service==='Google Business Profile setup' || service==='Website design and development' || service==='Structured network cabling';
  React.useEffect(()=>{ if(supported) onQuote([`Service: ${result.label || service}`,...(result.base>0?[`Subtotal excl. VAT: ${money(result.subtotal)}`,`VAT (16%): ${money(result.vat)}`,`Total including VAT: ${money(result.total)}`]:['Price: HYNOVA to confirm after scope assessment']),`Estimated delivery: ${result.delivery}`,...result.notes].join(' | ')); else onQuote(''); },[supported,result,onQuote,service]);
  return <div className="mt-6 rounded-2xl border border-[#e8e2e2] bg-[#fbf9f9] p-4 sm:p-5">
    <h3 className="text-base font-extrabold text-[#1E1B1C]">HYNOVA sizing & price guide</h3>
    <p className="mt-1 text-xs text-[#716769]">Answer the questions for the service you selected. Prices use the attached HYNOVA schedule; final scope is confirmed by survey.</p>
    {(service==='CCTV & security' || service.toLowerCase().includes('cctv') || service.toLowerCase().includes('security') || service.toLowerCase().includes('fenc')) && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold">What do you need?
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={kind} onChange={e=>setKind(e.target.value)}><option value="">Choose</option><option value="cctv">CCTV cameras</option><option value="razor">Razor wire</option><option value="fence">Electric fence</option><option value="combined">Both perimeter systems</option></select></label>
      {kind==='cctv' && <><label className="text-xs font-semibold">Property
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={property} onChange={e=>setProperty(e.target.value)}><option>Home / bungalow</option><option>Apartment / office / institution</option></select></label>
        <label className="text-xs font-semibold">Number of cameras
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={count} onChange={e=>setCount(Number(e.target.value))}>{[4,6,8,10,12,14,16].map(n=><option key={n} value={n}>{n} cameras</option>)}</select></label>
        <label className="text-xs font-semibold">Camera package
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={cameraPackage} onChange={e=>setCameraPackage(e.target.value)}><option value="analog">Analog Smart Hybrid Light</option><option value="analogColor">Analog ColorVu with audio</option><option value="ip2">IP 2MP</option><option value="ip4">IP 4MP Smart</option><option value="ipColor">IP 4MP ColorVu</option></select></label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={difficult} onChange={e=>setDifficult(e.target.checked)}/> Difficult site (high walls, long cable runs or concealed wiring)</label></>}
      {(kind==='razor'||kind==='fence'||kind==='combined') && <><label className="text-xs font-semibold">Plot dimensions
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={plotSize} onChange={e=>setPlotSize(e.target.value)}>{PLOT_PRESETS.map(p=><option key={p.label}>{p.label}</option>)}<option value="custom">Enter my own dimensions</option></select></label>
        {plotSize==='custom' && <div className="grid grid-cols-2 gap-2"><label className="text-xs">Frontage (ft)<input type="number" min="10" max="1000" value={customWidth} onChange={e=>setCustomWidth(Math.max(10,Number(e.target.value)||10))} className="mt-1 w-full rounded-lg border p-3"/></label><label className="text-xs">Depth (ft)<input type="number" min="10" max="1000" value={customDepth} onChange={e=>setCustomDepth(Math.max(10,Number(e.target.value)||10))} className="mt-1 w-full rounded-lg border p-3"/></label></div>}
        {kind!=='fence' && <label className="text-xs font-semibold">Razor coil size
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={coil} onChange={e=>setCoil(e.target.value)}><option value="450">450mm</option><option value="730">730mm</option><option value="900">900mm</option></select></label>}</>}
    </div>}
    {(service==='Gates & access control' || service.toLowerCase().includes('intercom') || service.toLowerCase().includes('gate')) && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Intercom type
      <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={kind} onChange={e=>setKind(e.target.value)}><option value="">Choose</option><option value="intercom">Video intercom</option><option value="gateMotor">Automatic gate motor</option></select></label>
      {kind==='intercom' && <><label className="text-xs font-semibold">Property package
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={intercom} onChange={e=>setIntercom(e.target.value)}><option value="home">Single home — KES 21,000</option><option value="office">Office — KES 27,000</option><option value="apartment">Apartment gate — KES 82,000</option><option value="multi">Multi-unit apartment</option><option value="institution">Institution — KES 97,500</option></select></label>
        {intercom==='multi' && <label className="text-xs font-semibold">Number of units (up to 15)<input className="mt-1 w-full rounded-lg border p-3 text-sm" type="number" min="1" max="15" value={units} onChange={e=>setUnits(Math.min(15,Math.max(1,Number(e.target.value)||1)))}/></label>}</>}
    </div>}
    {(service==='Google Business Profile setup' || service==='Website design and development') && <div className="mt-4 grid gap-3 rounded-xl border border-[#e8e2e2] bg-white p-4">
      {service==='Google Business Profile setup' ? <><p className="text-xs text-[#716769]">Standard one-off price: KES 20,000 before VAT. VAT is added below.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={addWebsite} onChange={e=>setAddWebsite(e.target.checked)} className="mt-0.5"/><span><strong>Add website design and development</strong><span className="block text-xs text-[#716769]">Optional add-on. HYNOVA will confirm the website scope, price and delivery time separately.</span></span></label></> : <><p className="text-xs text-[#716769]">Website requirements, price and delivery time are confirmed after scope assessment.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={addGoogleProfile} onChange={e=>setAddGoogleProfile(e.target.checked)} className="mt-0.5"/><span><strong>Add Google Business Profile setup</strong><span className="block text-xs text-[#716769]">Optional add-on: KES 20,000 before VAT.</span></span></label></>}
    </div>}
    {(service==='Solar & backup power' || service.toLowerCase().includes('solar') || service.toLowerCase().includes('backup power')) && <label className="mt-4 block text-xs font-semibold">What best describes your need?
      <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={solar} onChange={e=>setSolar(e.target.value)}><option value="essential">Essential backup — KES 35,000</option><option value="home">Home — KES 331,000</option><option value="large">Large — KES 378,000</option></select></label>}
    <label className="mt-4 flex items-center gap-2 text-xs"><input type="checkbox" checked={transport} onChange={e=>setTransport(e.target.checked)}/> Include standard KES 1,000 transport allowance (where applicable)</label>
    <div className="mt-4 rounded-xl bg-white p-4">
      <div className="text-xs font-bold text-[#716769]">{result.label || 'Select an option to see your estimate'}</div>
      {result.base>0 ? <><div className="mt-3 flex justify-between text-sm"><span>Price before VAT</span><strong>{money(result.base)}</strong></div>{result.transportCost>0&&<div className="mt-1 flex justify-between text-sm"><span>Transport allowance</span><strong>{money(result.transportCost)}</strong></div>}<div className="mt-2 flex justify-between border-t pt-2 text-sm"><span>Subtotal before VAT</span><strong>{money(result.subtotal)}</strong></div><div className="mt-1 flex justify-between text-sm"><span>VAT (16%)</span><strong>{money(result.vat)}</strong></div><div className="mt-3 flex justify-between border-t pt-3 text-base font-black"><span>Estimated total including VAT</span><span className="text-[#A71920]">{money(result.total)}</span></div></>:<p className="mt-2 text-xs text-[#716769]">Select the relevant service option to calculate a price from the approved schedule.</p>}<div className="mt-3 flex justify-between border-t pt-3 text-xs"><span>Estimated delivery / installation</span><strong>{result.delivery}</strong></div>
      {result.notes.map((n,i)=><p key={i} className="mt-2 text-xs text-[#716769]">{n}</p>)}
      <p className="mt-3 text-[11px] text-[#817678]">Indicative estimate only. VAT at 16% is added automatically to the pre-tax price above. Delivery / installation time is a planning estimate after site readiness and stock confirmation; HYNOVA confirms the schedule after reviewing the scope. A site survey may change the final price; transport, monitors, trunking, civil works and unlisted items may be additional.</p>
    </div>
  </div>;
};
