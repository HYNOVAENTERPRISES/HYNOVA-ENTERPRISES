import React, { useMemo, useState } from 'react';
import { GOOGLE_BUSINESS_PROFILE, HYNOVA_VAT_RATE, PLOT_PRESETS } from '../data/hynovaPricingPolicy';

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
  const [count,setCount]=useState(8); const [property,setProperty]=useState('Home / bungalow'); const [cameraPackage,setCameraPackage]=useState('analog');
  const [cameraType,setCameraType]=useState('wired'); const [alarmZones,setAlarmZones]=useState(4); const [alarmKind,setAlarmKind]=useState('residential');
  const [doorCount,setDoorCount]=useState(2); const [credential,setCredential]=useState('Fingerprint');
  const [networkDrops,setNetworkDrops]=useState(12); const [networkBuilding,setNetworkBuilding]=useState('Office');
  const [gateType,setGateType]=useState('Sliding'); const [gateWidth,setGateWidth]=useState(4); const [motorDuty,setMotorDuty]=useState('Residential');
  const [businessType,setBusinessType]=useState('Retail / shop'); const [profileStatus,setProfileStatus]=useState('Not yet created'); const [websiteTier,setWebsiteTier]=useState('basic');
  const [coil,setCoil]=useState('730');
  const [intercom,setIntercom]=useState('home'); const [units,setUnits]=useState(10);
  const [solar,setSolar]=useState('home'); const [difficult,setDifficult]=useState(false);
  const [transport,setTransport]=useState(false);
  const [plotSize,setPlotSize]=useState('50 × 100 ft (commonly called an eighth)'); const [customWidth,setCustomWidth]=useState(50); const [customDepth,setCustomDepth]=useState(100);
  const [addWebsite,setAddWebsite]=useState(false); const [addGoogleProfile,setAddGoogleProfile]=useState(false);
  const result=useMemo(()=>{
    let label='',base=0,notes:string[]=[];
    if(service==='CCTV installation'){
      if(cameraType==='wired'){
        const actualKey=cameraPackage;
        base=cctv[actualKey][count]||Math.round((cctv[actualKey][16]/16)*count); label=`${count}-camera ${packageNames[actualKey]} package`;
        notes.push('Published HYNOVA package includes equipment, cabling, installation and labour. For quantities outside the published 4–16 camera tiers, this is a proportional planning estimate; recorder channel capacity and storage will be confirmed.');
        if(difficult){base+=count*500;notes.push('Difficult-site allowance: KES 500 per camera.');}
        if(count===16 && actualKey.startsWith('ip')) notes.push('4TB storage included in the 16-camera tier.');
      } else {
        const unit:any={wifi:9000,solar4g:20000,ptz:35000,trail:28000,fisheye:22000};
        if(!unit[cameraType]) { base=0; label=`${count} ${cameraType==='thermal'?'thermal':'number-plate recognition'} cameras — scope quotation`; notes.push('Specialist camera pricing is confirmed after defining detection range, analytics, environmental conditions, recorder compatibility and site requirements.'); }
        else { base=count*unit[cameraType]; label=`${count} ${({wifi:'Wi-Fi',solar4g:'solar 4G SIM',ptz:'PTZ / auto-tracking',trail:'wildlife camera-trap',fisheye:'360° / fisheye'})[cameraType]} cameras — indicative market estimate`; }
        notes.push('Indicative competitive planning rate per camera, based on Kenya retail listings where available; final price depends on model, storage, mounts, solar panel/battery, network coverage and installation.');
        if(cameraType==='solar4g') notes.push('SIM/data bundles and memory cards are additional; confirm 4G coverage at the remote site.');
        if(cameraType==='trail') notes.push('Wildlife trail/camera-trap equipment is a budget allowance only; HYNOVA confirms suitable models, night illumination, trigger performance, weatherproofing and data retrieval before quotation.');
        if(cameraType==='ptz') notes.push('PTZ mounting poles, network links, power and advanced analytics may be additional.');
      }
    } else if(service==='Intruder alarm installation') {
      const perZone=alarmKind==='commercial'?12000:8500; base=Math.max(25000,alarmZones*perZone+16000); label=`${alarmKind==='commercial'?'Commercial':'Residential / shop'} intruder alarm — ${alarmZones} zones`;
      notes.push('Indicative market-based budget for panel, keypad, selected sensors, siren, backup battery and installation. Exact sensor count, GSM/IP communicator, integration and monitoring fees are confirmed after survey.');
    } else if(service==='Razor wire installation' || service==='Electric fencing'){
      {
        const preset=PLOT_PRESETS.find(p=>p.label===plotSize); const width=preset?.width||customWidth; const depth=preset?.depth||customDepth; const perimeterFeet=2*(width+depth); const perimeterMetres=perimeterFeet*0.3048;
        const idx=['450','730','900'].indexOf(coil); const kind=service==='Electric fencing'?'fence':'razor'; const table:any={razor:[[31500,38500,49000],[42000,52000,67000]],fence:[[82000],[95000]]};
        const p200=table[kind][0][kind==='fence'?0:idx]; const p300=table[kind][1][kind==='fence'?0:idx]; base=Math.round(p200+(perimeterFeet-200)*(p300-p200)/100);
        notes.push('Dimensions '+width+' × '+depth+' ft; approximate boundary '+Math.round(perimeterMetres)+' m. Published 40×60 and 50×100 prices are linearly scaled for planning; survey confirms exact quantities and price.');
        label=kind==='razor'?'Razor wire installation':'Electric fence installation';
        notes.push('Perimeter pricing is subject to site survey; brackets, supports and binding wire for razor-only installations are quoted after survey.');
      }
    } else if(service==='Automatic gate installation') { base=90000; label=`${motorDuty} ${gateType.toLowerCase()} gate automation (${gateWidth}m opening)`; notes.push('Indicative planning benchmark KES 60,000–150,000 installed for a typical residential installation. Gate weight, width, usage frequency, motor capacity, safety accessories and civil works affect the final quote.');
    } else if(service==='Biometric access control'){
      base=doorCount*4500; label=`Biometric access control — ${doorCount} door${doorCount===1?'':'s'}`; notes.push(`${credential} access selected. Workbook labour guide is KES 4,500 per door/terminal; final equipment, controller, locks, cabling and integration are confirmed after assessment.`);
    } else if(service==='Structured network cabling'){
      base=networkDrops*1500; label=`Structured network cabling — ${networkDrops} data drops` ; notes.push(`${networkBuilding} installation. Workbook labour guide is KES 1,500 per data drop; cable, faceplates, patch panels, switches, containment and testing are confirmed after site assessment.`);
    } else if(service==='Video intercom installation'){
      const prices:any={home:21000,office:27000,apartment:82000,multi:221500,institution:97500};
      base=intercom==='multi'?66500+15500*units:prices[intercom]; label=`Video intercom — ${intercom==='multi'?units+' apartment units':intercom}`;
      notes.push('Electric gate locks are quoted separately. Apartment shared equipment plus KES 15,500 per unit, up to 15 units.');
    } else if(service==='Solar and backup power systems'){
      const prices:any={essential:35000,home:331000,large:378000};
      base=prices[solar]||0; label=`Solar power — ${solar==='essential'?'Essential backup':solar}`;
      notes.push('Includes equipment and labour; transport is quoted separately. Final system size is confirmed after appliance/load assessment.');
    } else if(service==='Google Business Profile setup') {
      base=GOOGLE_BUSINESS_PROFILE.listPrice;label='Google Business Profile setup';notes.push(GOOGLE_BUSINESS_PROFILE.note); notes.push(`Business type: ${businessType}. Current profile status: ${profileStatus}.`);
    } else if(service==='Website design and development') {
      base=websiteTier==='basic'?35000:65000; label=websiteTier==='basic'?'Basic business website (up to 5 pages)':'Business website (up to 10 pages)'; notes.push(websiteTier==='basic'?'Includes mobile-friendly design, up to 5 pages, contact form, WhatsApp button and Google Maps/location section.':'Includes up to 10 pages, tailored business design, enquiry forms, WhatsApp, gallery/services and analytics setup.'); notes.push('Domain registration, hosting renewals, copywriting, photography, paid plugins, e-commerce, M-Pesa checkout and custom integrations are excluded unless specifically included in the written quotation.');
    } else {
      label='Manual technical assessment'; notes.push('HYNOVA will confirm the scope, price and delivery estimate for this service. No unrelated services are added to the quotation.');
    }
    const addonWebsite=service==='Google Business Profile setup' && addWebsite;
    const addonGoogle=service==='Website design and development' && addGoogleProfile;
    if(addonWebsite){base+=websiteTier==='basic'?35000:65000;label=`${label} + ${websiteTier==='basic'?'Basic website':'Business website'}`;notes.push(`${websiteTier==='basic'?'Basic website KES 35,000':'Business website KES 65,000'} before VAT added. Website scope: ${websiteTier==='basic'?'up to 5 pages':'up to 10 pages'}; confirm content, domain and hosting before order.`);}
    if(addonGoogle){base+=GOOGLE_BUSINESS_PROFILE.listPrice;label=`${label} + Google Business Profile setup`;notes.push('Google Business Profile add-on: KES 20,000 before VAT.');}
    const transportCost=transport?1000:0;
    const subtotal=base+transportCost;
    const delivery = '2–7 days';
    const vat=Math.round(subtotal*VAT);
    const total=subtotal+vat;
    return {label,base,transportCost,subtotal,vat,total,delivery,notes};
  },[service,count,property,cameraPackage,cameraType,alarmZones,alarmKind,coil,intercom,units,solar,difficult,transport,plotSize,customWidth,customDepth,addWebsite,addGoogleProfile,doorCount,credential,networkDrops,networkBuilding,gateType,gateWidth,motorDuty,businessType,profileStatus,websiteTier ]);
  const supported = ['CCTV installation','Intruder alarm installation','Electric fencing','Razor wire installation','Automatic gate installation','Biometric access control','Video intercom installation','Solar and backup power systems','Structured network cabling','Google Business Profile setup','Website design and development'].includes(service);
  React.useEffect(()=>{ if(supported) onQuote([`Service: ${result.label || service}`,...(result.base>0?[`Subtotal excl. VAT: ${money(result.subtotal)}`,`VAT (16%): ${money(result.vat)}`,`Total including VAT: ${money(result.total)}`]:['Price: HYNOVA to confirm after scope assessment']),`Estimated delivery: ${result.delivery}`,...result.notes].join(' | ')); else onQuote(''); },[supported,result,onQuote,service]);
  return <div className="mt-6 rounded-2xl border border-[#e8e2e2] bg-[#fbf9f9] p-4 sm:p-5">
    <h3 className="text-base font-extrabold text-[#1E1B1C]">HYNOVA sizing & price guide</h3>
    <p className="mt-1 text-xs text-[#716769]">Answer the questions for the service you selected. Prices use the attached HYNOVA schedule; final scope is confirmed by survey.</p>
    {service==='CCTV installation' && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold sm:col-span-2">Property / environment<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={property} onChange={e=>setProperty(e.target.value)}>{['Home / bungalow','Shop / retail premises','Office / commercial building','Apartment / residential estate','School / university','Hospital / clinic','Hotel / hospitality','Warehouse / factory','Farm / ranch / agricultural site','Wildlife conservancy / national park','Remote wildlife research / camera-trap site','Construction site','Parking area / yard','Institution / public facility','Other property'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label className="text-xs font-semibold">Camera system type<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={cameraType} onChange={e=>setCameraType(e.target.value)}><option value="wired">Wired DVR / NVR cameras</option><option value="wifi">Wi-Fi cameras</option><option value="solar4g">Solar-powered 4G SIM cameras</option><option value="ptz">PTZ / auto-tracking cameras</option><option value="trail">Wildlife trail / camera-trap cameras</option><option value="thermal">Thermal / heat-detection cameras</option><option value="anpr">Number-plate recognition cameras</option><option value="fisheye">360° / fisheye cameras</option></select></label>
      {cameraType==='wired' && <label className="text-xs font-semibold">Wired camera package<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={cameraPackage} onChange={e=>setCameraPackage(e.target.value)}><option value="analog">Analog Smart Hybrid Light</option><option value="analogColor">Analog ColorVu with audio</option><option value="ip2">IP 2MP</option><option value="ip4">IP 4MP Smart</option><option value="ipColor">IP 4MP ColorVu</option></select></label>}
      {cameraType!=='wired' && <p className="text-xs text-[#716769]">Choose a camera quantity below. Remote systems need a site-specific check for power, mobile signal, mounting and data retrieval.</p>}
      <label className="text-xs font-semibold">Number of cameras<input type="number" min="1" max="256" value={count} onChange={e=>setCount(Math.max(1,Math.min(256,Number(e.target.value)||1)))} className="mt-1 w-full rounded-lg border p-3 text-sm"/></label>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={difficult} onChange={e=>setDifficult(e.target.checked)}/> Difficult site (high walls, long cable runs or concealed wiring)</label>
    </div>}
    {service==='Intruder alarm installation' && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Property type<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={alarmKind} onChange={e=>setAlarmKind(e.target.value)}><option value="residential">Home / shop / small premises</option><option value="commercial">Commercial / warehouse / multi-zone</option></select></label><label className="text-xs font-semibold">Alarm zones / protected areas<input type="number" min="2" max="64" value={alarmZones} onChange={e=>setAlarmZones(Math.max(2,Math.min(64,Number(e.target.value)||2)))} className="mt-1 w-full rounded-lg border p-3 text-sm"/></label><p className="text-xs text-[#716769] sm:col-span-2">Optional features include door/window contacts, motion detectors, glass-break sensors, panic buttons, sirens, app/SMS alerts and battery backup. Monitoring subscriptions are separate.</p></div>}
    {(service==='Electric fencing' || service==='Razor wire installation') && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold">Plot dimensions
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={plotSize} onChange={e=>setPlotSize(e.target.value)}>{PLOT_PRESETS.map(p=><option key={p.label}>{p.label}</option>)}<option value="custom">Enter my own dimensions</option></select></label>
      {plotSize==='custom' && <div className="grid grid-cols-2 gap-2"><label className="text-xs">Frontage (ft)<input type="number" min="10" max="1000" value={customWidth} onChange={e=>setCustomWidth(Math.max(10,Number(e.target.value)||10))} className="mt-1 w-full rounded-lg border p-3"/></label><label className="text-xs">Depth (ft)<input type="number" min="10" max="1000" value={customDepth} onChange={e=>setCustomDepth(Math.max(10,Number(e.target.value)||10))} className="mt-1 w-full rounded-lg border p-3"/></label></div>}
      {service==='Razor wire installation' && <label className="text-xs font-semibold">Razor coil size
        <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={coil} onChange={e=>setCoil(e.target.value)}><option value="450">450mm</option><option value="730">730mm</option><option value="900">900mm</option></select></label>}
    </div>}
    {service==='Automatic gate installation' && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Gate type<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={gateType} onChange={e=>setGateType(e.target.value)}><option>Sliding</option><option>Swing</option><option>Barrier</option></select></label><label className="text-xs font-semibold">Clear opening width (metres)<input type="number" min="1" max="20" value={gateWidth} onChange={e=>setGateWidth(Math.max(1,Number(e.target.value)||1))} className="mt-1 w-full rounded-lg border p-3 text-sm"/></label><label className="text-xs font-semibold">Usage level<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={motorDuty} onChange={e=>setMotorDuty(e.target.value)}><option>Residential</option><option>Commercial</option><option>High-traffic</option></select></label><p className="text-xs text-[#716769] sm:col-span-2">Indicative market estimate only; final motor capacity and quote require gate weight and site assessment.</p></div>}
    {service==='Biometric access control' && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Number of doors / entry points<input type="number" min="1" max="100" value={doorCount} onChange={e=>setDoorCount(Math.max(1,Math.min(100,Number(e.target.value)||1)))} className="mt-1 w-full rounded-lg border p-3 text-sm"/></label><label className="text-xs font-semibold">Preferred access method<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={credential} onChange={e=>setCredential(e.target.value)}><option>Fingerprint</option><option>Face recognition</option><option>Card / PIN</option><option>Not sure — advise me</option></select></label></div>}
    {service==='Structured network cabling' && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Number of network points / drops<input type="number" min="1" max="300" value={networkDrops} onChange={e=>setNetworkDrops(Math.max(1,Math.min(300,Number(e.target.value)||1)))} className="mt-1 w-full rounded-lg border p-3 text-sm"/></label><label className="text-xs font-semibold">Site type<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={networkBuilding} onChange={e=>setNetworkBuilding(e.target.value)}><option>Office</option><option>Home</option><option>School</option><option>Commercial premises</option></select></label></div>}
    {service==='Google Business Profile setup' && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Business type<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={businessType} onChange={e=>setBusinessType(e.target.value)}><option>Retail / shop</option><option>Professional services</option><option>Hospitality</option><option>Contractor / trades</option><option>Health / wellness</option><option>Other business</option></select></label><label className="text-xs font-semibold">Google Business Profile status<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={profileStatus} onChange={e=>setProfileStatus(e.target.value)}><option>Not yet created</option><option>Already exists — needs access or updates</option><option>Suspended / verification issue</option><option>Not sure</option></select></label></div>}
    {service==='Website design and development' && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold sm:col-span-2">Choose a website package<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={websiteTier} onChange={e=>setWebsiteTier(e.target.value)}><option value="basic">Basic — up to 5 pages · KES 35,000</option><option value="business">Business — up to 10 pages · KES 65,000</option></select></label><p className="text-xs text-[#716769] sm:col-span-2">Basic: mobile-friendly pages, contact form, WhatsApp and map. Business: up to 10 pages, tailored design, lead forms, gallery and analytics. Domain and hosting are quoted separately. E-commerce and custom integrations are not included in these tiers.</p></div>}
    {service==='Video intercom installation' && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Property package
      <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={intercom} onChange={e=>setIntercom(e.target.value)}><option value="home">Single home — KES 21,000</option><option value="office">Office — KES 27,000</option><option value="apartment">Apartment gate — KES 82,000</option><option value="multi">Multi-unit apartment</option><option value="institution">Institution — KES 97,500</option></select></label>
      {intercom==='multi' && <label className="text-xs font-semibold">Number of units (up to 15)<input className="mt-1 w-full rounded-lg border p-3 text-sm" type="number" min="1" max="15" value={units} onChange={e=>setUnits(Math.min(15,Math.max(1,Number(e.target.value)||1)))}/></label>}</div>}
    {service==='Solar and backup power systems' && <label className="mt-4 block text-xs font-semibold">What best describes your need?
      <select className="mt-1 w-full rounded-lg border p-3 text-sm" value={solar} onChange={e=>setSolar(e.target.value)}><option value="essential">Essential backup — KES 35,000</option><option value="home">Home — KES 331,000</option><option value="large">Large — KES 378,000</option></select></label>}
    {(service==='Google Business Profile setup' || service==='Website design and development') && <div className="mt-4 grid gap-3 rounded-xl border border-[#e8e2e2] bg-white p-4">
      {service==='Google Business Profile setup' ? <><p className="text-xs text-[#716769]">Standard one-off price: KES 20,000 before VAT. VAT is added below.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={addWebsite} onChange={e=>setAddWebsite(e.target.checked)} className="mt-0.5"/><span><strong>Add website design and development</strong><span className="block text-xs text-[#716769]">Choose a website package below.</span></span></label>{addWebsite && <label className="block text-xs font-semibold">Website package<select className="mt-1 w-full rounded-lg border p-3 text-sm" value={websiteTier} onChange={e=>setWebsiteTier(e.target.value)}><option value="basic">Basic — up to 5 pages · KES 35,000</option><option value="business">Business — up to 10 pages · KES 65,000</option></select></label>}</> : <><p className="text-xs text-[#716769]">Website requirements, price and delivery time are confirmed after scope assessment.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={addGoogleProfile} onChange={e=>setAddGoogleProfile(e.target.checked)} className="mt-0.5"/><span><strong>Add Google Business Profile setup</strong><span className="block text-xs text-[#716769]">Optional add-on: KES 20,000 before VAT.</span></span></label></>}
    </div>}

    <label className="mt-4 flex items-center gap-2 text-xs"><input type="checkbox" checked={transport} onChange={e=>setTransport(e.target.checked)}/> Include standard KES 1,000 transport allowance (where applicable)</label>
    <div className="mt-4 rounded-xl bg-white p-4">
      <div className="text-xs font-bold text-[#716769]">{result.label || 'Select an option to see your estimate'}</div>
      {result.base>0 ? <><div className="mt-3 flex justify-between text-sm"><span>Price before VAT</span><strong>{money(result.base)}</strong></div>{result.transportCost>0&&<div className="mt-1 flex justify-between text-sm"><span>Transport allowance</span><strong>{money(result.transportCost)}</strong></div>}<div className="mt-2 flex justify-between border-t pt-2 text-sm"><span>Subtotal before VAT</span><strong>{money(result.subtotal)}</strong></div><div className="mt-1 flex justify-between text-sm"><span>VAT (16%)</span><strong>{money(result.vat)}</strong></div><div className="mt-3 flex justify-between border-t pt-3 text-base font-black"><span>Estimated total including VAT</span><span className="text-[#A71920]">{money(result.total)}</span></div></>:<p className="mt-2 text-xs text-[#716769]">Select the relevant service option to calculate a price from the approved schedule.</p>}<div className="mt-3 flex justify-between border-t pt-3 text-xs"><span>Estimated delivery / installation</span><strong>{result.delivery}</strong></div>
      {result.notes.map((n,i)=><p key={i} className="mt-2 text-xs text-[#716769]">{n}</p>)}
      <p className="mt-3 text-[11px] text-[#817678]">Indicative estimate only. VAT at 16% is added automatically to the pre-tax price above. Delivery / installation time is a planning estimate after site readiness and stock confirmation; HYNOVA confirms the schedule after reviewing the scope. A site survey may change the final price; transport, monitors, trunking, civil works and unlisted items may be additional.</p>
    </div>
  </div>;
};
