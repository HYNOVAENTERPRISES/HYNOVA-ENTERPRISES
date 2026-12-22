declare global {
  interface Window {
    turnstile?: { render: (container: string, options: { sitekey: string; callback: (token: string) => void; 'expired-callback': () => void; 'error-callback': () => void }) => string };
  }
}

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { getApiUrl } from '../services/apiConfig';

const tradeGroups: Record<string,string[]> = {
  'CCTV & electronic security':['CCTV installation','CCTV configuration and troubleshooting','Security systems','Access control'],
  'Electrical & solar':['Electrical installation','Electrical maintenance'],
  'Networking & connectivity':['Networking','Fibre and connectivity'],
  'Smart systems':['Smart home systems','Access control'],
  'Property maintenance':['Property maintenance']
};
const counties = ['Nairobi','Kiambu','Mombasa','Nakuru','Machakos','Kajiado','Uasin Gishu','Kisumu','Nyeri','Meru','Other'];
const optionSets = {
  "tools": [
    "Cordless drill / impact driver",
    "Hammer drill / rotary hammer",
    "Screwdriver and precision tool set",
    "Ladders",
    "Extension ladder",
    "Scaffolding / work platform",
    "Crimping tools",
    "RJ45 crimper and network tester",
    "Cable toner / tracer",
    "Multimeter",
    "Clamp meter",
    "Insulation resistance tester",
    "Laptop for configuration",
    "CCTV test monitor",
    "PoE tester",
    "Fibre optic power meter",
    "OTDR / fibre test kit",
    "Fusion splicer",
    "Cable pulling rods / fish tape",
    "Conduit bender and cutter",
    "Electrical hand tools",
    "Earth tester",
    "Solar installation tools",
    "MC4 crimper / solar tester",
    "Battery tester",
    "Welding machine",
    "Grinder / cutting tools",
    "Gate motor programming tools",
    "Access control programming tools",
    "Intercom test tools",
    "PPE / safety harness",
    "Safety boots / helmet / gloves",
    "Vehicle / service van",
    "Other tools available"
  ],
  "projects": [
    "Single-family homes",
    "Gated communities / residential estates",
    "Apartments / multi-storey buildings",
    "Landlords / rental properties",
    "Retail shops / boutiques",
    "Supermarkets / shopping centres",
    "Restaurants / hotels / hospitality",
    "Offices / corporate premises",
    "Schools / colleges / universities",
    "Hospitals / clinics",
    "Churches / religious facilities",
    "Factories / industrial facilities",
    "Warehouses / logistics yards",
    "Farms / agricultural properties",
    "Construction sites / new builds",
    "Government / public facilities",
    "Parking areas / vehicle yards",
    "Perimeter security projects",
    "Large campuses / multi-building sites",
    "Small repairs / service calls",
    "Preventive maintenance contracts",
    "System upgrades / expansions",
    "New system installations",
    "Emergency fault response"
  ],
  "areas": [
    "Nairobi CBD",
    "Westlands / Parklands",
    "Kilimani / Kileleshwa / Lavington",
    "Karen / Lang'ata",
    "Embakasi / Industrial Area",
    "Roysambu / Kasarani / Ruaraka",
    "Kahawa / Githurai",
    "Ruiru / Juja / Thika",
    "Kiambu / Kiambu Road",
    "Limuru / Tigoni",
    "Kikuyu / Kinoo",
    "Ngong / Kiserian",
    "Kitengela / Athi River / Syokimau",
    "Machakos Town",
    "Nakuru Town",
    "Naivasha",
    "Nyeri",
    "Meru",
    "Eldoret",
    "Kisumu",
    "Mombasa / Nyali",
    "Other counties / willing to travel"
  ],
  "days": [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
    "Public holidays"
  ],
  "times": [
    "Early mornings",
    "Standard daytime hours",
    "Evenings",
    "Overnight / night shifts",
    "Weekends",
    "Emergency call-outs",
    "Short-notice assignments",
    "Flexible / by agreement"
  ],
  "transport": [
    "Own car",
    "Company / employer vehicle access",
    "Own motorcycle",
    "Bicycle",
    "Public transport",
    "Can arrange hired transport",
    "Can travel with a HYNOVA team",
    "No independent transport currently"
  ],
  "roles": [
    "Lead technician / team leader",
    "Installer",
    "Assistant technician / helper",
    "Site supervisor",
    "Maintenance technician",
    "Commissioning / configuration technician",
    "Survey / assessment technician",
    "Project coordinator"
  ],
  "systems": [
    "Analogue CCTV",
    "HD analogue / TVI / CVI / AHD",
    "IP CCTV",
    "NVR / DVR configuration",
    "Remote viewing / mobile apps",
    "Video intercom",
    "Audio intercom",
    "Biometric access control",
    "Card / keypad access control",
    "Time attendance systems",
    "Electric fencing",
    "Gate automation",
    "Intruder alarms",
    "Structured cabling",
    "LAN / WAN networking",
    "Wi-Fi / wireless links",
    "Fibre optic networks",
    "Solar PV systems",
    "Inverters and battery backup",
    "Smart home automation",
    "PA / public address systems",
    "Fire detection systems",
    "AI / software / business automation"
  ],
  "qualifications": [
    "NITA / trade test certificate",
    "TVET / technical college certificate",
    "Diploma in electrical / electronics",
    "Electrical installation qualification",
    "EPRA licence (where applicable)",
    "Solar PV training / certification",
    "Networking certification",
    "CCTV / security systems training",
    "Manufacturer product training",
    "Apprenticeship / on-the-job training",
    "Currently studying",
    "No formal certificate; practical experience"
  ],
  "safety": [
    "Working at heights training",
    "First aid training",
    "Electrical safety training",
    "PPE available",
    "Risk assessment / method statement experience",
    "Fire safety training",
    "No formal safety training yet"
  ]
};
const OptionPicker:React.FC<{label:string;options:string[];selected:string[];onChange:(value:string[])=>void;hint?:string}> = ({label,options,selected,onChange,hint}) => <fieldset className="rounded-xl border border-[#EEECEC] p-4"><legend className="px-1 text-sm font-bold">{label}</legend>{hint&&<p className="mb-3 text-xs text-[#716669]">{hint}</p>}<div className="grid gap-3 sm:grid-cols-2">{options.map(option=><label key={option} className="flex items-start gap-2 text-sm font-normal"><input type="checkbox" checked={selected.includes(option)} onChange={()=>onChange(selected.includes(option)?selected.filter(x=>x!==option):[...selected,option])} className="mt-0.5 accent-[#C01E25]"/>{option}</label>)}</div></fieldset>;

type FormState = {
  applicantType:'INDIVIDUAL'|'COMPANY';companyName:string;companyRegistrationNumber:string;companyKraPin:string;companyYears:string;companyTeamSize:string;companyDocuments:string[];companyServices:string[];
  fullName:string;preferredName:string;phone:string;whatsapp:string;email:string;county:string;town:string;workLocations:string;
  experienceYears:string;specialties:string[];otherSkills:string;systemsKnowledge:string;tools:string[];projectExperience:string[];serviceAreas:string[];availabilityDays:string[];availabilityWindows:string[];transportOptions:string[];projectRoles:string[];systemsWorked:string[];qualificationTypes:string[];safetyTraining:string[];qualifications:string;trainingInstitutions:string;
  availability:string;workingHours:string;engagement:string;emergency:boolean;travel:boolean;typicalCharge:string;chargeBasis:string;
  typicalHours:string;transport:string;materials:string;preferredHourlyRate:string;projectPayment:boolean;paymentMethod:string;
  experienceSummary:string;references:string;privacyConsent:boolean;termsAccepted:boolean;website:string;
  idType:'NATIONAL_ID'|'PASSPORT';idCountry:string;identityNumber:string;turnstileToken:string;
};
const initialForm:FormState={applicantType:'INDIVIDUAL',companyName:'',companyRegistrationNumber:'',companyKraPin:'',companyYears:'',companyTeamSize:'',companyDocuments:[],companyServices:[],fullName:'',preferredName:'',phone:'',whatsapp:'',email:'',county:'Nairobi',town:'',workLocations:'',experienceYears:'',specialties:[],otherSkills:'',systemsKnowledge:'',tools:[],projectExperience:[],serviceAreas:[],availabilityDays:[],availabilityWindows:[],transportOptions:[],projectRoles:[],systemsWorked:[],qualificationTypes:[],safetyTraining:[],qualifications:'',trainingInstitutions:'',availability:'',workingHours:'',engagement:'Part-time',emergency:false,travel:false,typicalCharge:'',chargeBasis:'Per project',typicalHours:'',transport:'',materials:'',preferredHourlyRate:'',projectPayment:true,paymentMethod:'M-Pesa',experienceSummary:'',references:'',privacyConsent:false,termsAccepted:false,website:'',idType:'NATIONAL_ID',idCountry:'KE',identityNumber:'',turnstileToken:''};
const steps=['Welcome','Personal information','Location','Technical expertise','Experience & qualifications','Availability & preferences','Tools & equipment','Review & submit'];
const inputClass='mt-1 w-full rounded-xl border border-[#DDD7D8] bg-white p-3 text-sm font-normal focus:border-[#C01E25] focus:outline-none focus:ring-2 focus:ring-[#C01E25]/15';
const Field:React.FC<{label:string;children:React.ReactNode;hint?:string;required?:boolean}>=({label,children,hint,required})=><label className="block text-sm font-semibold text-[#1E1B1C]">{label}{required&&<span className="text-[#C01E25]"> *</span>}{children}{hint&&<span className="mt-1 block text-xs font-normal text-[#716669]">{hint}</span>}</label>;

interface TechnicianApplicationProps { onNavigate?: (view: import('../types').AppView) => void; }

export const TechnicianApplication: React.FC<TechnicianApplicationProps> = ({ onNavigate }) => {
  const [form,setForm]=useState<FormState>(initialForm);
  const [step,setStep]=useState(0);
  const [singleApplicationConfirmed,setSingleApplicationConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [reference,setReference]=useState('');
  const [isDuplicate,setIsDuplicate]=useState(false);
  const [turnstileSiteKey,setTurnstileSiteKey]=useState('');
  const [turnstileReady,setTurnstileReady]=useState(false);
  const [submissionKey] = useState(() => {
    const storageKey = 'hynova-technician-application-submission-key';
    try {
      const existing = window.sessionStorage.getItem(storageKey);
      if (existing) return existing;
      const created = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `hna-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      window.sessionStorage.setItem(storageKey, created);
      return created;
    } catch {
      return typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `hna-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }
  });
  useEffect(()=>{
    let active=true;
    fetch(getApiUrl('/api/public/technician-application-config')).then(r=>r.json()).then((data:{success?:boolean;turnstileSiteKey?:string})=>{
      if(active&&data.success&&data.turnstileSiteKey)setTurnstileSiteKey(data.turnstileSiteKey);
    }).catch(()=>undefined);
    return()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!turnstileSiteKey||step!==7)return;
    const renderWidget=()=>{
      if(!window.turnstile||!document.getElementById('hynova-technician-turnstile'))return;
      const container=document.getElementById('hynova-technician-turnstile');
      if(container?.dataset.widgetRendered==='true')return;
      window.turnstile.render('#hynova-technician-turnstile',{
        sitekey:turnstileSiteKey,callback:(token:string)=>{update('turnstileToken',token);setTurnstileReady(true);},
        'expired-callback':()=>{update('turnstileToken','');setTurnstileReady(false);},
        'error-callback':()=>{update('turnstileToken','');setTurnstileReady(false);}
      });
      if(container)container.dataset.widgetRendered='true';
    };
    if(window.turnstile){renderWidget();return;}
    let script=document.querySelector<HTMLScriptElement>('script[data-hynova-turnstile]');
    if(!script){script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;script.dataset.hynovaTurnstile='true';document.head.appendChild(script);}
    const timer=window.setInterval(()=>{if(window.turnstile){renderWidget();window.clearInterval(timer);}},150);
    return()=>window.clearInterval(timer);
  },[turnstileSiteKey,step]);
  const update=(key:keyof FormState,value:unknown)=>setForm(prev=>({...prev,[key]:value}));
  const toggleSkill=(skill:string)=>setForm(prev=>({...prev,specialties:prev.specialties.includes(skill)?prev.specialties.filter(x=>x!==skill):[...prev.specialties,skill]}));
  const selectedTrades=useMemo(()=>Object.entries(tradeGroups).filter(([,items])=>items.some(x=>form.specialties.includes(x))).map(([trade])=>trade),[form.specialties]);
  const validateStep=()=>{
    if(step===0&&!singleApplicationConfirmed)return 'Please confirm that you will submit one application only.';
    if(step===1&&form.applicantType==='COMPANY'&&(!form.companyName.trim()||!form.companyRegistrationNumber.trim()||form.companyDocuments.length===0))return 'Enter the registered company name and registration number, and select the company documents available.';
    if(step===1&&(!form.fullName.trim()||!/^((\+?254)|0)?[17]\d{8}$/.test(form.phone.replace(/[\s-]/g,''))||!/^\S+@\S+\.\S+$/.test(form.email)))return 'Enter your full name, a valid Kenyan mobile number and email address.';
    if(step===2&&(!form.county||!form.town.trim()))return 'Choose your county and enter your town or area.';
    if(step===3&&form.specialties.length===0)return 'Select at least one service you are experienced in.';
    if(step===4&&(!form.experienceYears||!/^\d+$/.test(form.experienceYears)||Number(form.experienceYears)>60||form.projectExperience.length===0))return 'Select your years of experience and at least one project type.';
    if(step===1&&(!form.identityNumber.trim()||!form.idCountry||!form.idType))return 'Enter your identity document details to continue.';
    if(step===7&&(!form.termsAccepted||!form.privacyConsent))return 'Please accept the professional commitments and privacy notice before submitting.';
    return '';
  };
  const goNext=()=>{const message=validateStep();if(message){setError(message);return;}setError('');setStep(s=>Math.min(7,s+1));window.scrollTo({top:0,behavior:'smooth'});};
  const goBack=()=>{setError('');setStep(s=>Math.max(0,s-1));window.scrollTo({top:0,behavior:'smooth'});};
  const submit=async(e:React.FormEvent)=>{e.preventDefault();if(step!==7)return;const message=validateStep();if(message){setError(message);return;}if(!form.turnstileToken){setError('Complete the security verification before submitting.');return;}setBusy(true);setError('');
    try{const response=await fetch(getApiUrl('/api/technician-applications'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,identityNumber:form.identityNumber,turnstileToken:form.turnstileToken,submissionKey})});const data=await response.json() as {success?:boolean;duplicate?:boolean;applicationRef?:string;message?:string;error?:string};if(data.duplicate&&data.applicationRef){setIsDuplicate(true);setReference(data.applicationRef);try{window.sessionStorage.removeItem('hynova-technician-application-submission-key');}catch{}window.scrollTo({top:0,behavior:'smooth'});return;}if(!response.ok||!data.success)throw new Error(data.error||data.message||'Your application could not be submitted.');setIsDuplicate(false);setReference(data.applicationRef||'Submitted');try{window.sessionStorage.removeItem('hynova-technician-application-submission-key');}catch{}window.scrollTo({top:0,behavior:'smooth'});}
    catch(err){setError(err instanceof Error?err.message:'Your application could not be submitted.');}finally{setBusy(false);}
  };
  if(reference)return <section className="mx-auto max-w-3xl px-4 py-20 text-center"><div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><CheckCircle2 className="h-9 w-9"/></div><p className="text-xs font-bold uppercase tracking-widest text-[#C01E25]">{isDuplicate?'Existing HYNOVA application found':'HYNOVA Technician Application received'}</p><h1 className="mt-3 text-3xl font-black">{isDuplicate?'You already have an application.':'Thank you for applying.'}</h1><p className="mt-3 text-[#5C4D50]">{isDuplicate?'We found an application already registered to your identity document. You do not need to submit another application. Please use the reference below for any follow-up.':<>Your application is recorded as <strong>PENDING REVIEW</strong>. Submission does not guarantee acceptance or work opportunities.</>}</p><p className="mt-5 text-xs font-bold uppercase tracking-wide text-[#5C4D50]">Application reference</p><p className="mt-2 inline-block rounded-xl bg-[#EEECEC] px-5 py-3 font-mono font-bold">{reference}</p><p className="mt-5 text-sm text-[#5C4D50]">{isDuplicate?'Keep this existing reference and contact HYNOVA if you need to amend your application.':'Keep this reference for follow-up. HYNOVA will contact you after the initial review.'}</p></section>;
  const progress=step===0?0:Math.round((step/7)*100);
  return <section className="bg-[#FAF9F9] py-10 sm:py-14"><div className="mx-auto max-w-3xl px-4">
    <header className="mb-7"><span className="text-xs font-bold uppercase tracking-widest text-[#C01E25]">HYNOVA Technician Network</span><h1 className="mt-2 text-3xl font-black sm:text-4xl">Join the HYNOVA Technician Network.</h1><p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#5C4D50]">Tell us about yourself and the technical services you provide. We will guide you through a few short steps. Registration is free; every application is reviewed before approval.</p></header>
    <div className="mb-5 rounded-2xl border border-[#EEECEC] bg-white p-4 sm:p-5" aria-label="Application progress"><div className="flex items-center justify-between gap-3"><span className="text-xs font-bold text-[#C01E25]">STEP {step+1} OF 8</span><span className="text-xs font-semibold text-[#5C4D50]">{step===0?'Welcome':steps[step]}</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-[#EEECEC]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><div className="h-full rounded-full bg-[#C01E25] transition-all" style={{width:`${progress}%`}}/></div><p className="mt-2 text-right text-xs text-[#716669]">{progress}% complete</p></div>
    <form onSubmit={submit} className="rounded-2xl border border-[#EEECEC] bg-white p-5 shadow-sm sm:p-8">
      {step===0&&<div className="space-y-5"><h2 className="text-2xl font-extrabold">Who is applying to join the HYNOVA Network?</h2><p className="text-sm text-[#5C4D50]">Choose the route that matches the applicant.</p><div className="rounded-xl border border-[#BB0D15]/25 bg-[#FFF5F5] p-4" role="note"><p className="text-sm font-extrabold text-[#BB0D15]">IMPORTANT: ONE APPLICATION PER APPLICANT</p><p className="mt-2 text-sm leading-relaxed text-[#5C4D50]">Please submit your application only once. Multiple applications using the same identity document or email address will be recognised as duplicates and will not be processed separately. Submitting another application will not speed up the review. After submitting, keep your application reference. If you need to correct or update information, contact HYNOVA instead of submitting another application.</p><label className="mt-3 flex items-start gap-2 text-sm font-semibold text-[#2D2D2D]"><input type="checkbox" checked={singleApplicationConfirmed} onChange={e=>setSingleApplicationConfirmed(e.target.checked)} className="mt-1 accent-[#BB0D15]"/>I confirm that I am submitting one application only and understand that duplicate applications will not be processed separately.</label></div><div className="grid gap-3 sm:grid-cols-2"><button type="button" onClick={()=>update('applicantType','INDIVIDUAL')} className={form.applicantType==='INDIVIDUAL'?'rounded-xl border-2 border-[#C01E25] bg-[#FDF3F3] p-4 text-left':'rounded-xl border-2 border-[#EEECEC] p-4 text-left'}><strong>Individual technician</strong><span className="mt-1 block text-xs">I am applying as a technician or tradesperson.</span></button><button type="button" onClick={()=>update('applicantType','COMPANY')} className={form.applicantType==='COMPANY'?'rounded-xl border-2 border-[#C01E25] bg-[#FDF3F3] p-4 text-left':'rounded-xl border-2 border-[#EEECEC] p-4 text-left'}><strong>Registered company</strong><span className="mt-1 block text-xs">We are applying as a business or technical firm.</span></button></div><p className="text-sm leading-relaxed text-[#5C4D50]">We want to understand your skills, experience and the work you are equipped to undertake. Your answers help our team review your application fairly and match relevant opportunities where appropriate.</p><ul className="list-disc space-y-2 pl-5 text-sm text-[#5C4D50]"><li>Eight guided steps, with your answers kept as you move back and forth.</li><li>Trade-specific skills and qualification details.</li><li>You can review everything before submitting.</li></ul><p className="rounded-xl bg-[#F0C9CB]/25 p-3 text-xs text-[#5C4D50]">Have your service areas, experience details and any relevant licences or certificates ready. Not every trade requires the same qualification.</p>{onNavigate&&<button type="button" onClick={()=>onNavigate('how-it-works')} className="text-sm font-bold text-[#C01E25] underline underline-offset-4">Learn how HYNOVA works</button>}</div>}
      {step===1&&<div className="space-y-4"><h2 className="text-xl font-extrabold">Personal information</h2><p className="text-sm text-[#5C4D50]">How can we identify and contact you?</p>{form.applicantType==='COMPANY'&&<div className="sm:col-span-2 rounded-xl border border-[#EEECEC] bg-[#FAF9F9] p-4"><h3 className="font-bold">Company identity and statutory information</h3><p className="mt-1 text-xs">Provide registered business details. The person completing this form is the authorised contact.</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><Field label="Registered company / business name" required><input value={form.companyName} onChange={e=>update('companyName',e.target.value)} className={inputClass}/></Field><Field label="Company registration number" required><input value={form.companyRegistrationNumber} onChange={e=>update('companyRegistrationNumber',e.target.value)} className={inputClass}/></Field><Field label="KRA PIN (if registered)"><input value={form.companyKraPin} onChange={e=>update('companyKraPin',e.target.value.toUpperCase())} className={inputClass}/></Field><Field label="Years in operation"><input type="number" min="0" max="150" value={form.companyYears} onChange={e=>update('companyYears',e.target.value)} className={inputClass}/></Field><Field label="Technical team size"><select value={form.companyTeamSize} onChange={e=>update('companyTeamSize',e.target.value)} className={inputClass}><option value="">Select team size</option><option>1 person</option><option>2–5 people</option><option>6–10 people</option><option>11–20 people</option><option>More than 20 people</option></select></Field></div><div className="mt-3"><OptionPicker label="Company documents available" options={['Certificate of incorporation / business registration','KRA PIN certificate','Valid tax compliance certificate','CR12 / official ownership record (where applicable)','Relevant trade / professional licences','NCA registration (where applicable)','EPRA licence (where applicable)','Business permits / county licences','Public liability insurance (if held)','Health and safety documents','Not yet available / requires follow-up']} selected={form.companyDocuments} onChange={v=>update('companyDocuments',v)} hint="Select all documents currently held. HYNOVA may request copies through a secure verification process."/></div><div className="mt-3"><OptionPicker label="Company services" options={['CCTV and electronic security','Access control and intercom','Electric fencing and gate automation','Electrical installation and maintenance','Solar PV and backup power','Networking, structured cabling and fibre','Smart home and building automation','Property maintenance','AI and business automation','Multi-trade project delivery']} selected={form.companyServices} onChange={v=>update('companyServices',v)}/></div></div>}<div className="grid gap-4 sm:grid-cols-2"><Field label="Full legal name" required><input autoComplete="name" required value={form.fullName} onChange={e=>update('fullName',e.target.value)} className={inputClass}/></Field><Field label="Preferred name"><input value={form.preferredName} onChange={e=>update('preferredName',e.target.value)} className={inputClass}/></Field><Field label="Mobile number" required hint="Use a Kenyan mobile number, e.g. 0712 345 678."><input type="tel" autoComplete="tel" required value={form.phone} onChange={e=>update('phone',e.target.value)} className={inputClass}/></Field><Field label="WhatsApp number"><input type="tel" value={form.whatsapp} onChange={e=>update('whatsapp',e.target.value)} className={inputClass}/></Field><Field label="Email address" required><input type="email" autoComplete="email" required value={form.email} onChange={e=>update('email',e.target.value)} className={inputClass}/></Field><div className="sm:col-span-2 rounded-xl border border-[#EEECEC] bg-[#FAF9F9] p-4 space-y-3"><h3 className="font-bold">Identity verification</h3><p className="text-xs text-[#5C4D50]">Your document number is converted to a keyed cryptographic fingerprint for duplicate checks. HYNOVA does not store the document number itself or include it in emails.</p><div className="grid gap-3 sm:grid-cols-2"><Field label="Issuing country (2-letter ISO code)" required><input value={form.idCountry} onChange={e=>{const country=e.target.value.toUpperCase().replace(/[^A-Z]/g,'').slice(0,2);update('idCountry',country);update('idType',country==='KE'?'NATIONAL_ID':'PASSPORT');}} placeholder="KE" maxLength={2} pattern="[A-Za-z]{2}" className={inputClass}/></Field><Field label="Document type" required><select value={form.idType} onChange={e=>update('idType',e.target.value)} className={inputClass}><option value="NATIONAL_ID">National ID</option><option value="PASSPORT">Passport</option></select></Field><Field label={form.idType==='NATIONAL_ID'?'National ID number':'Passport number'} required><input type="password" autoComplete="off" value={form.identityNumber} onChange={e=>update('identityNumber',e.target.value)} className={inputClass} maxLength={16}/></Field></div><p className="text-xs text-[#716669]">Kenyan applicants must use a National ID. Applicants from other countries must use a passport. Identity data is used only for secure duplicate detection and restricted verification.</p></div></div></div>}
      {step===2&&<div className="space-y-4"><h2 className="text-xl font-extrabold">Where are you based?</h2><p className="text-sm text-[#5C4D50]">Tell us your home base and the places you can reasonably serve.</p><div className="grid gap-4 sm:grid-cols-2"><Field label="County" required><select value={form.county} onChange={e=>update('county',e.target.value)} className={inputClass}>{counties.map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Town or area" required><input value={form.town} onChange={e=>update('town',e.target.value)} placeholder="e.g. Ruiru, Nyali, Eldoret" className={inputClass}/></Field><div className="sm:col-span-2"><OptionPicker label="Service areas you can cover" options={optionSets.areas} selected={form.serviceAreas} onChange={v=>update('serviceAreas',v)} hint="Select counties or areas where you can reliably take assignments."/><Field label="Other locations / travel notes (optional)"><input value={form.workLocations} onChange={e=>update('workLocations',e.target.value)} placeholder="Add any other towns or travel limits" className={inputClass}/></Field></div></div></div>}
      {step===3&&<div className="space-y-4"><h2 className="text-xl font-extrabold">Technical expertise</h2><p className="text-sm text-[#5C4D50]">Choose the trade areas that best describe your work. Select all that apply.</p><div className="space-y-4">{Object.entries(tradeGroups).map(([trade,items])=><fieldset key={trade} className="rounded-xl border border-[#EEECEC] p-4"><legend className="px-1 text-sm font-bold">{trade}</legend><div className="grid gap-3 sm:grid-cols-2">{items.map(skill=><label key={skill} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={form.specialties.includes(skill)} onChange={()=>toggleSkill(skill)} className="mt-0.5 accent-[#C01E25]"/>{skill}</label>)}</div></fieldset>)}</div><Field label="Other specialisations" hint="Add a skill not listed above."><input value={form.otherSkills} onChange={e=>update('otherSkills',e.target.value)} placeholder="Describe other technical services" className={inputClass}/></Field></div>}
      {step===4&&<div className="space-y-4"><h2 className="text-xl font-extrabold">Experience and qualifications</h2><p className="text-sm text-[#5C4D50]">Tell us what you have done and include credentials relevant to your selected trade.</p><div className="grid gap-4 sm:grid-cols-2"><Field label="Years of practical experience" required><input type="number" min="0" max="60" value={form.experienceYears} onChange={e=>update('experienceYears',e.target.value)} className={inputClass}/></Field><div className="sm:col-span-2"><OptionPicker label="Training and qualifications" options={optionSets.qualifications} selected={form.qualificationTypes} onChange={v=>update('qualificationTypes',v)} hint="Select all that apply. Licences are checked separately where required."/></div><Field label="Training institution(s)"><input value={form.trainingInstitutions} onChange={e=>update('trainingInstitutions',e.target.value)} className={inputClass}/></Field></div><OptionPicker label="Types of projects you have worked on" options={optionSets.projects} selected={form.projectExperience} onChange={v=>update('projectExperience',v)} hint="Select all that apply. This helps us match you to suitable work."/><OptionPicker label="Your usual project role" options={optionSets.roles} selected={form.projectRoles} onChange={v=>update('projectRoles',v)}/><OptionPicker label="Systems you have worked with" options={optionSets.systems} selected={form.systemsWorked} onChange={v=>update('systemsWorked',v)} hint="Select only systems you have practical experience with."/><Field label="Brief project experience notes (optional)" hint="Add a short example only if useful."><textarea rows={2} value={form.experienceSummary} onChange={e=>update('experienceSummary',e.target.value)} placeholder="e.g. Installed 16-camera systems for homes and shops." className={inputClass}/></Field>{selectedTrades.some(x=>x==='Electrical & solar')&&<Field label="Electrical / solar licences or qualifications" hint="If applicable to the work you undertake."><textarea rows={3} value={form.qualifications} onChange={e=>update('qualifications',e.target.value)} placeholder="List relevant licence type, level and status, or write Not applicable." className={inputClass}/></Field>}{!selectedTrades.some(x=>x==='Electrical & solar')&&<Field label="Relevant certificates or qualifications" hint="Optional; list only credentials relevant to your trade."><textarea rows={3} value={form.qualifications} onChange={e=>update('qualifications',e.target.value)} placeholder="Name the certificate, issuer and status, if applicable." className={inputClass}/></Field>}<Field label="Professional references (optional)"><textarea rows={2} value={form.references} onChange={e=>update('references',e.target.value)} className={inputClass}/></Field><p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Do not enter National ID numbers or upload identity documents here. If identity or licence verification is required, HYNOVA will provide a separate restricted verification process.</p></div>}
      {step===5&&<div className="space-y-4"><h2 className="text-xl font-extrabold">Availability and work preferences</h2><div className="grid gap-4 sm:grid-cols-2"><div className="sm:col-span-2"><OptionPicker label="Available days" options={optionSets.days} selected={form.availabilityDays} onChange={v=>update('availabilityDays',v)}/><div className="mt-3"><OptionPicker label="Availability" options={optionSets.times} selected={form.availabilityWindows} onChange={v=>update('availabilityWindows',v)}/></div></div><Field label="Engagement preference"><select value={form.engagement} onChange={e=>update('engagement',e.target.value)} className={inputClass}><option>Full-time</option><option>Part-time</option><option>Project-based</option></select></Field><Field label="Preferred payment method"><select value={form.paymentMethod} onChange={e=>update('paymentMethod',e.target.value)} className={inputClass}><option>M-Pesa</option><option>Bank transfer</option><option>Other</option></select></Field></div><label className="flex gap-2 text-sm"><input type="checkbox" checked={form.emergency} onChange={e=>update('emergency',e.target.checked)} className="accent-[#C01E25]"/>Available for emergency call-outs</label><label className="flex gap-2 text-sm"><input type="checkbox" checked={form.travel} onChange={e=>update('travel',e.target.checked)} className="accent-[#C01E25]"/>Willing to travel outside my home area</label></div>}
      {step===6&&<div className="space-y-4"><h2 className="text-xl font-extrabold">Tools and equipment</h2><p className="text-sm text-[#5C4D50]">List the tools, test equipment, transport or resources you can access for the trades you selected.</p><OptionPicker label="Tools and equipment you own or can access" options={optionSets.tools} selected={form.tools} onChange={v=>update('tools',v)} hint="Select the tools you can reliably bring to a project."/><Field label="Other tools (optional)"><input value={form.systemsKnowledge} onChange={e=>update('systemsKnowledge',e.target.value)} placeholder="Add any tools not listed" className={inputClass}/></Field><OptionPicker label="Transport available" options={optionSets.transport} selected={form.transportOptions} onChange={v=>update('transportOptions',v)}/><OptionPicker label="Safety training and readiness" options={optionSets.safety} selected={form.safetyTraining} onChange={v=>update('safetyTraining',v)}/><Field label="Materials arrangements (optional)"><select value={form.materials} onChange={e=>update('materials',e.target.value)} className={inputClass}><option value="">Select an option</option><option>HYNOVA / client supplies materials</option><option>I can source materials with approval</option><option>Depends on the project</option></select></Field><Field label="Typical project charge (optional)"><input value={form.typicalCharge} onChange={e=>update('typicalCharge',e.target.value)} className={inputClass}/></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Charging basis"><select value={form.chargeBasis} onChange={e=>update('chargeBasis',e.target.value)} className={inputClass}><option>Per project</option><option>Per camera / unit</option><option>Per hour</option><option>Per day</option></select></Field><Field label="Typical project duration"><input value={form.typicalHours} onChange={e=>update('typicalHours',e.target.value)} className={inputClass}/></Field><Field label="Preferred hourly compensation (optional)"><input value={form.preferredHourlyRate} onChange={e=>update('preferredHourlyRate',e.target.value)} className={inputClass}/></Field></div><label className="flex gap-2 text-sm"><input type="checkbox" checked={form.projectPayment} onChange={e=>update('projectPayment',e.target.checked)} className="accent-[#C01E25]"/>I am willing to discuss an agreed project-based payment structure.</label></div>}
      {step===7&&<div className="space-y-5"><h2 className="text-xl font-extrabold">Review your application</h2><p className="text-sm text-[#5C4D50]">Check your answers below. Use Back to make any corrections before submitting.</p><div className="grid gap-3 sm:grid-cols-2">{[['Name',form.fullName],['Phone',form.phone],['Email',form.email],['Location',`${form.town}, ${form.county}`],['Service areas',[...form.serviceAreas,form.workLocations].filter(Boolean).join(', ')||'Not specified'],['Trade skills',form.specialties.join(', ')],['Other skills',form.otherSkills||'Not specified'],['Experience',`${form.experienceYears} years`],['Project types',form.projectExperience.join(', ')],['Project roles',form.projectRoles.join(', ')],['Systems worked on',form.systemsWorked.join(', ')],['Training',form.qualificationTypes.join(', ')],['Safety readiness',form.safetyTraining.join(', ')],['Project notes',form.experienceSummary||'Not specified'],['Qualifications',form.qualifications||'Not specified'],['Availability',[...form.availabilityDays,...form.availabilityWindows].join(', ')||'Not specified'],['Tools / equipment',[...form.tools,form.systemsKnowledge].filter(Boolean).join(', ')||'Not specified'],['Transport',form.transportOptions.join(', ')||'Not specified'],['Commercial preferences',`${form.engagement}; ${form.chargeBasis}; ${form.paymentMethod}`]].map(([label,value])=><div key={label} className="rounded-xl bg-[#FAF9F9] p-3"><p className="text-xs font-bold uppercase tracking-wide text-[#716669]">{label}</p><p className="mt-1 break-words text-sm text-[#1E1B1C]">{value}</p></div>)}</div><div className="rounded-xl border border-[#EEECEC] p-4"><p className="text-sm font-bold">Security verification</p><p className="mb-3 text-xs text-[#5C4D50]">Complete the security check before submitting. Your identity document number is not shown in this review.</p><div id="hynova-technician-turnstile" className="min-h-[65px]"></div>{!turnstileSiteKey&&<p className="text-xs text-amber-800">Security verification is loading. If it does not appear, refresh the page or contact HYNOVA.</p>}{turnstileReady&&<p className="text-xs text-emerald-700">Security check completed.</p>}</div><div className="space-y-3 border-t border-[#EEECEC] pt-4"><p className="text-sm font-bold">Professional commitments</p><ul className="list-disc space-y-1 pl-5 text-xs text-[#5C4D50]"><li>I will provide accurate information and accept assignments only within my competence.</li><li>I will follow approved project scopes, safety requirements and customer privacy rules.</li><li>I will not collect unofficial payments from HYNOVA customers.</li><li>I will provide completion evidence; additional hours require approval.</li><li>Compensation and engagement terms will be agreed before accepting any assignment.</li></ul><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={form.termsAccepted} onChange={e=>update('termsAccepted',e.target.checked)} className="mt-1 accent-[#C01E25]"/>I accept the professional commitments above.</label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={form.privacyConsent} onChange={e=>update('privacyConsent',e.target.checked)} className="mt-1 accent-[#C01E25]"/>I consent to HYNOVA processing this application for recruitment, verification and network administration.</label></div><input aria-hidden="true" tabIndex={-1} autoComplete="off" value={form.website} onChange={e=>update('website',e.target.value)} className="hidden"/></div>}
      {error&&<p role="alert" aria-live="polite" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="mt-8 flex flex-col-reverse gap-3 border-t border-[#EEECEC] pt-5 sm:flex-row sm:items-center sm:justify-between"><button type="button" onClick={goBack} disabled={step===0||busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#DDD7D8] px-5 py-3 text-sm font-bold text-[#332d2e] disabled:invisible"><ArrowLeft className="h-4 w-4"/>Back</button>{step<7?<button type="button" onClick={goNext} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C01E25] px-6 py-3 text-sm font-extrabold text-white hover:bg-[#a1181e]"> {step===0?'Start Application':'Continue'} <ArrowRight className="h-4 w-4"/></button>:<button type="submit" disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#C01E25] px-6 py-3 text-sm font-extrabold text-white disabled:opacity-60">{busy?'Submitting application…':'Submit HYNOVA Technician Application'} <CheckCircle2 className="h-4 w-4"/></button>}</div>
      <p className="mt-4 text-center text-xs text-[#716669]">Registration is free. Applications are reviewed and are not automatically approved. Your answers are submitted securely to HYNOVA for review.</p>
    </form>
  </div></section>;
};
