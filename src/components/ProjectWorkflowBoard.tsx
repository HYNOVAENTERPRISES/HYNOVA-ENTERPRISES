import React, { useEffect, useState } from 'react';
import { ProcurementPanel } from './ProcurementPanel';
import { ProductIntelligencePanel } from './ProductIntelligencePanel';
import { LeadSiteSurveyPanel } from './LeadSiteSurveyPanel';
import { getApiUrl, getAuthHeaders } from '../services/apiConfig';
import { ProductCostDatabaseService } from '../data/productCostDatabase';

type Lead = { lead_ref:string; customer_name:string; requested_service:string; customer_request:string; county:string; town:string };
type Technician = { technicianId:string; fullName:string; status:string };
type PackageOption={package_code:string;package_name:string;category:string;description:string;published_price_kes:number|null;price_basis:string;includes_labour:number;includes_transport:number;requires_site_survey:number;source_document:string};
type Workflow = {
  workflow_id:string; lead_ref:string; quote_ref:string; customer_name:string; requested_service:string;
  town:string; county:string; project_scope:string; hardware_subtotal_kes:number; labour_kes:number;
  vat_kes:number; grand_total_kes:number; status:string; technician_ref:string|null; technician_name:string|null;
  technician_level:string|null; approved_hours:number|null; completion_notes:string|null; evidence?:Array<{type:string;url:string;description:string}>;
  technician_payout_kes:number|null; platform_fee_kes:number|null; payout_status:string|null; bom_valid:number; management_approval_required:number; management_approved_by:string|null; commercial_assessed_at:string|null; quote_version:number;
};
const money=(value:number)=>'KES '+Number(value||0).toLocaleString('en-KE');

export const ProjectWorkflowBoard:React.FC=()=>{
 const [leads,setLeads]=useState<Lead[]>([]),[workflows,setWorkflows]=useState<Workflow[]>([]),[technicians,setTechnicians]=useState<Technician[]>([]),[packages,setPackages]=useState<PackageOption[]>([]);
 const [canViewCommercials,setCanViewCommercials]=useState(false),[canApproveCommercialExceptions,setCanApproveCommercialExceptions]=useState(false),[canViewTechnicianBriefs,setCanViewTechnicianBriefs]=useState(false);
 const [technicianBriefs,setTechnicianBriefs]=useState<Record<string,any>>({}),[versionHistory,setVersionHistory]=useState<Record<string,any>>({});
 const [leadRef,setLeadRef]=useState(''),[scope,setScope]=useState(''),[hardware,setHardware]=useState(''),[labour,setLabour]=useState(''),[packageCode,setPackageCode]=useState('');
 const [bomJson,setBomJson]=useState(''),[directCost,setDirectCost]=useState(''),[upfrontCost,setUpfrontCost]=useState(''),[pricingMode,setPricingMode]=useState<'cost_plus'|'published_fixed'>('cost_plus');
 const [riskFlags,setRiskFlags]=useState({pricingUncertain:false,technicalRiskUnresolved:false,unusualExpenditureRequired:false,pricingUncertaintyNotes:'',technicalRiskNotes:'',unusualExpenditureNotes:''});
 const [assign,setAssign]=useState<Record<string,{technicianRef:string;level:string;hours:string}>>({});
 const [completion,setCompletion]=useState<Record<string,{notes:string;url:string;description:string}>>({});
 const [links,setLinks]=useState<Record<string,string>>({}),[busy,setBusy]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[assessment,setAssessment]=useState<{message:string;status:string}|null>(null);
 const [profitability,setProfitability]=useState<Record<string,any>>({});

 const load=async()=>{
  setError('');
  try{
   const headers=await getAuthHeaders();
   const [lr,wr,tr]=await Promise.all([
    fetch(getApiUrl('/api/operations/leads'),{credentials:'include',headers}),
    fetch(getApiUrl('/api/operations/project-workflows'),{credentials:'include',headers}),
    fetch(getApiUrl('/api/operations/technicians'),{credentials:'include',headers})
   ]);
   const [ld,wd,td]=await Promise.all([lr.json(),wr.json(),tr.json()]) as [
    {success?:boolean;leads?:Lead[];error?:string},
    {success?:boolean;workflows?:Workflow[];error?:string;canViewCommercials?:boolean;canApproveCommercialExceptions?:boolean;canViewTechnicianBriefs?:boolean},
    {success?:boolean;technicians?:Technician[];error?:string}
   ];
   if(!lr.ok||!ld.success)throw new Error(ld.error||'Could not load enquiries.');
   if(!wr.ok||!wd.success)throw new Error(wd.error||'Could not load project workflows. Apply Preview migration 0012_quotation_commercial_controls.sql if required.');
   const packageResponse=await fetch(getApiUrl('/api/operations/package-catalog'),{credentials:'include',headers});if(packageResponse.ok){const pd=await packageResponse.json() as {success?:boolean;packages?:PackageOption[]};if(pd.success)setPackages(pd.packages||[]);}
   setLeads(ld.leads||[]);setWorkflows(wd.workflows||[]);setTechnicians(tr.ok&&td.success?td.technicians||[]:[]);setCanViewCommercials(Boolean(wd.canViewCommercials));setCanApproveCommercialExceptions(Boolean(wd.canApproveCommercialExceptions));setCanViewTechnicianBriefs(Boolean(wd.canViewTechnicianBriefs));
   if(!leadRef&&ld.leads?.[0]){setLeadRef(ld.leads[0].lead_ref);setScope(ld.leads[0].customer_request);setAssessment(null);}
  }catch(e){setError(e instanceof Error?e.message:'Unable to load project workflow.');}
 };

 useEffect(()=>{void load();},[]);

 const act=async(key:string,url:string,body?:unknown)=>{
  setBusy(key);setError('');setMessage('');
  try{
   const response=await fetch(getApiUrl(url),{method:body?'POST':'GET',credentials:'include',headers:await getAuthHeaders(),...(body?{body:JSON.stringify(body)}:{})});
   const data=await response.json() as {success?:boolean;error?:string;customerQuoteUrl?:string;customerCompletionUrl?:string;status?:string;workflow?:{workflowId:string};commercial?:{bomValid?:boolean;managementApprovalRequired?:boolean}};
   if(!response.ok||!data.success)throw new Error(data.error||'The workflow action failed.');
   if(data.customerQuoteUrl)setLinks(p=>({...p,[key]:data.customerQuoteUrl!}));
   if(data.customerCompletionUrl)setLinks(p=>({...p,[key]:data.customerCompletionUrl!}));
   setMessage(data.customerQuoteUrl?'Quote approved. Share the customer link below.':data.customerCompletionUrl?'Work submitted. Share the customer confirmation link below.':`Workflow updated: ${data.status||'success'}`);
   await load();
   return data;
  }catch(e){setError(e instanceof Error?e.message:'The workflow action failed.');return null;}
  finally{setBusy('');}
 };

 const assessScope=async()=>{
  const lead=leads.find(item=>item.lead_ref===leadRef);
  if(!lead)return;
  setBusy('assessment');setError('');setAssessment(null);
  try{
   const response=await fetch(getApiUrl('/api/recommend'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestedService:lead.requested_service,customerRequest:lead.customer_request})});
   const data=await response.json() as {success?:boolean;data?:{status:string;message:string;requestedService:string};error?:string};
   if(!response.ok||!data.success||!data.data)throw new Error(data.error||'Scope check could not be completed.');
   setAssessment({status:data.data.status,message:data.data.message});
  }catch(e){setError(e instanceof Error?e.message:'Scope check could not be completed.');}
  finally{setBusy('');}
 };
 const syncProductCatalog=async()=>{
  setBusy('catalog-sync');setError('');setMessage('');
  try{
   const products=ProductCostDatabaseService.getProducts().map(({sku,name,category,unit})=>({sku,name,category,unit}));
   const response=await fetch(getApiUrl('/api/operations/product-cost-catalog/sync'),{method:'POST',credentials:'include',headers:await getAuthHeaders(),body:JSON.stringify({products})});
   const data=await response.json() as {success?:boolean;error?:string;synced?:number;staleRecords?:number;message?:string};
   if(!response.ok||!data.success)throw new Error(data.error||'Product catalogue sync failed.');
   setMessage((data.message||'Product identities synced.')+' Synced records: '+(data.synced||products.length)+'.');
  }catch(e){setError(e instanceof Error?e.message:'Product catalogue sync failed.');}
  finally{setBusy('');}
 };
 const createQuote=async()=>{
  if(!leadRef||!scope.trim())return;
  let bom:unknown=null;
  if(canViewCommercials){
   try{bom=JSON.parse(bomJson);}catch{setError('BOM must be valid JSON. Add all required items, or explicitly confirm no materials are required.');return;}
   if(!directCost.trim()||!upfrontCost.trim()){setError('Enter total direct project cost and verified upfront cash requirement.');return;}
  }
  const data=await act('create','/api/operations/project-workflows',{leadRef,projectScope:scope,hardwareSubtotalKes:Number(hardware),labourKes:Number(labour),packageCode:packageCode||undefined});
  if(data?.success&&data.workflow?.workflowId){
   if(canViewCommercials){
    const commercial=await act(data.workflow.workflowId,`/api/operations/project-workflows/${encodeURIComponent(data.workflow.workflowId)}/commercial`,{bom,directCostKes:Number(directCost),upfrontCostKes:Number(upfrontCost),pricingMode,riskFlags});
    if(commercial?.commercial?.bomValid){setHardware('');setLabour('');setPackageCode('');setBomJson('');setDirectCost('');setUpfrontCost('');setRiskFlags({pricingUncertain:false,technicalRiskUnresolved:false,unusualExpenditureRequired:false,pricingUncertaintyNotes:'',technicalRiskNotes:'',unusualExpenditureNotes:''});}
   } else {setHardware('');setLabour('');}
  }
 };

 const reassessQuote=async(w:Workflow)=>{
  let bom:unknown;
  try{bom=JSON.parse(bomJson);}catch{setError('BOM must be valid JSON.');return;}
  if(!directCost.trim()||!upfrontCost.trim()){setError('Enter total direct project cost and upfront cash requirement before reassessing.');return;}
  let changeReason:string|undefined;
  if(w.commercial_assessed_at){const entered=window.prompt('Reason for revising quotation version '+(w.quote_version||1)+':');if(!entered||entered.trim().length<8){setError('A version change reason of at least 8 characters is required.');return;}changeReason=entered.trim();}
  const result=await act(w.workflow_id,'/api/operations/project-workflows/'+encodeURIComponent(w.workflow_id)+'/commercial',{bom,directCostKes:Number(directCost),upfrontCostKes:Number(upfrontCost),pricingMode,riskFlags,changeReason});
  if(result?.commercial?.bomValid){setBomJson('');setDirectCost('');setUpfrontCost('');setRiskFlags({pricingUncertain:false,technicalRiskUnresolved:false,unusualExpenditureRequired:false,pricingUncertaintyNotes:'',technicalRiskNotes:'',unusualExpenditureNotes:''});}
 };
 const viewVersionHistory=async(w:Workflow)=>{
  setBusy('versions-'+w.workflow_id);setError('');
  try{
   const response=await fetch(getApiUrl('/api/operations/project-workflows/'+encodeURIComponent(w.workflow_id)+'/versions'),{credentials:'include',headers:await getAuthHeaders()});
   const data=await response.json() as {success?:boolean;error?:string;currentVersion?:number;history?:any[]};
   if(!response.ok||!data.success)throw new Error(data.error||'Quotation version history could not be loaded.');
   setVersionHistory(p=>({...p,[w.workflow_id]:data}));
  }catch(e){setError(e instanceof Error?e.message:'Quotation version history could not be loaded.');}
  finally{setBusy('');}
 };
 const viewTechnicianBrief=async(w:Workflow)=>{
  setBusy('brief-'+w.workflow_id);setError('');
  try{
   const response=await fetch(getApiUrl('/api/operations/project-workflows/'+encodeURIComponent(w.workflow_id)+'/technician-brief'),{credentials:'include',headers:await getAuthHeaders()});
   const data=await response.json() as {success?:boolean;error?:string;brief?:Record<string,any>};
   if(!response.ok||!data.success||!data.brief)throw new Error(data.error||'Technician brief could not be prepared.');
   setTechnicianBriefs(p=>({...p,[w.workflow_id]:data.brief}));
  }catch(e){setError(e instanceof Error?e.message:'Technician brief could not be prepared.');}
  finally{setBusy('');}
 };
 const viewProfitability=async(w:Workflow)=>{
  setBusy('profitability-'+w.workflow_id);setError('');
  try{
   const response=await fetch(getApiUrl(`/api/operations/project-workflows/${encodeURIComponent(w.workflow_id)}/commercial`),{credentials:'include',headers:await getAuthHeaders()});
   const data=await response.json() as {success?:boolean;error?:string;commercial?:Record<string,any>};
   if(!response.ok||!data.success||!data.commercial)throw new Error(data.error||'Internal profitability report is not available to this role.');
   setProfitability(p=>({...p,[w.workflow_id]:data.commercial}));
  }catch(e){setError(e instanceof Error?e.message:'Internal profitability report could not be loaded.');}
  finally{setBusy('');}
 };

 const downloadPdf=async(w:Workflow)=>{
  setBusy(w.workflow_id);setError('');
  try{
   const response=await fetch(getApiUrl(`/api/operations/project-workflows/${encodeURIComponent(w.workflow_id)}/quote.pdf`),{credentials:'include',headers:await getAuthHeaders()});
   if(!response.ok){const d=await response.json() as {error?:string};throw new Error(d.error||'PDF could not be generated.');}
   const blob=await response.blob(),url=URL.createObjectURL(blob),anchor=document.createElement('a');
   anchor.href=url;anchor.download=`${w.quote_ref}.pdf`;anchor.click();URL.revokeObjectURL(url);
  }catch(e){setError(e instanceof Error?e.message:'PDF could not be generated.');}
  finally{setBusy('');}
 };

 const assignTech=async(w:Workflow)=>{
  const form=assign[w.workflow_id]||{technicianRef:'',level:'PROFESSIONAL',hours:'8'};
  await act(w.workflow_id,`/api/operations/project-workflows/${encodeURIComponent(w.workflow_id)}/assign`,{technicianRef:form.technicianRef,technicianLevel:form.level,approvedHours:Number(form.hours)});
 };
 const submitCompletion=async(w:Workflow)=>{
  const form=completion[w.workflow_id]||{notes:'',url:'',description:''};
  await act(w.workflow_id,`/api/operations/project-workflows/${encodeURIComponent(w.workflow_id)}/complete`,{completionNotes:form.notes,evidence:[{type:'photo',url:form.url,description:form.description}]});
 };

 return <section className="space-y-6">
  <header className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-extrabold">HYNOVA Project Workflow</h2><p className="mt-1 max-w-3xl text-sm text-[#5C4D50]">Move a real D1 enquiry through a staff-approved quote, customer acceptance, technician assignment, work evidence, customer sign-off and an internal payout calculation. No live payment is initiated here.</p></div><button onClick={()=>void load()} className="rounded-xl border px-4 py-2 text-sm font-bold">Refresh</button></header>
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  {message&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
  <ProductIntelligencePanel />
  <section className="rounded-2xl border bg-white p-5 space-y-3"><h3 className="font-extrabold">Prepare a quotation from an enquiry</h3>
   {canViewCommercials&&<button disabled={!!busy} onClick={()=>void syncProductCatalog()} className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50">{busy==='catalog-sync'?'Syncing catalogue…':'Sync product identities to canonical catalogue'}</button>}
   {leads.length===0?<p className="text-sm text-[#5C4D50]">No D1 enquiries are available. Submit a test enquiry through the public guided journey first.</p>:<>
    <label className="block text-sm font-semibold">Customer enquiry<select value={leadRef} onChange={e=>{const next=leads.find(x=>x.lead_ref===e.target.value);setLeadRef(e.target.value);setScope(next?.customer_request||'');setAssessment(null);}} className="mt-1 w-full rounded-lg border p-3">{leads.map(l=><option key={l.lead_ref} value={l.lead_ref}>{l.lead_ref} · {l.customer_name} · {l.requested_service}</option>)}</select></label>
    <div className="flex flex-wrap items-center gap-2"><button type="button" disabled={!!busy||!leadRef} onClick={()=>void assessScope()} className="rounded-lg border px-4 py-2 text-xs font-bold disabled:opacity-50">{busy==='assessment'?'Checking…':'Run preliminary scope check'}</button>{assessment&&<span className="text-xs font-semibold text-amber-800">Assessment: {assessment.status.replaceAll('_',' ')}</span>}</div>{assessment&&<p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{assessment.message}</p>}<label className="block text-sm font-semibold">HYNOVA-approved project scope<textarea rows={3} value={scope} onChange={e=>{setScope(e.target.value);setAssessment(null);}} className="mt-1 w-full rounded-lg border p-3"/></label>
        <label className="block text-sm font-semibold">HYNOVA published package (optional)
     <select value={packageCode} onChange={e=>{const p=packages.find(x=>x.package_code===e.target.value);setPackageCode(e.target.value);if(p){setHardware(String(p.published_price_kes??''));if(p.includes_labour)setLabour('0');setPricingMode(p.price_basis==='FIXED_PUBLISHED'?'published_fixed':'cost_plus');}}} className="mt-1 w-full rounded-lg border p-3">
      <option value="">No package selected</option>{packages.map(p=><option key={p.package_code} value={p.package_code}>{p.package_name} · {p.price_basis.replaceAll('_',' ')} · {p.published_price_kes===null?'survey quotation':money(p.published_price_kes)}{p.includes_labour?' · installation included':''}</option>)}
     </select>
    </label>
    {leadRef&&<LeadSiteSurveyPanel leadRef={leadRef}/>}
<div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Published package / equipment and materials before VAT (KES)<input type="number" min="0" step="1" value={hardware} onChange={e=>setHardware(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label><label className="text-sm font-semibold">Labour / installation before VAT (KES)<input type="number" min="0" step="1" value={labour} disabled={Boolean(packages.find(p=>p.package_code===packageCode)?.includes_labour)} onChange={e=>setLabour(e.target.value)} className="mt-1 w-full rounded-lg border p-3 disabled:bg-slate-100"/>{packages.find(p=>p.package_code===packageCode)?.includes_labour&&<span className="block text-xs text-slate-500">Installation is already included in this package; no separate customer labour line is allowed.</span>}</label></div>
    {canViewCommercials&&<>
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="text-sm font-semibold">Pricing basis<select value={pricingMode} onChange={e=>setPricingMode(e.target.value as 'cost_plus'|'published_fixed')} className="mt-1 w-full rounded-lg border p-3"><option value="cost_plus">Cost-plus (approved 25% markup)</option><option value="published_fixed">Published HYNOVA fixed package (no extra markup)</option></select></label>
     <label className="text-sm font-semibold">Total direct project cost (KES)<input type="number" min="0" step="1" value={directCost} onChange={e=>setDirectCost(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label>
     <label className="text-sm font-semibold">Cash required before delivery / installation (KES)<input type="number" min="0" step="1" value={upfrontCost} onChange={e=>setUpfrontCost(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label>
    </div>
    <label className="block text-sm font-semibold">Complete bill of materials (JSON)<textarea rows={5} value={bomJson} onChange={e=>setBomJson(e.target.value)} placeholder="Paste the complete BOM JSON. Each line needs SKU, name, category, supplier, quantity, unitCostKes, costVerifiedAt and costSource; supplier_quote also needs supplierQuoteRef." className="mt-1 w-full rounded-lg border p-3 font-mono text-xs"/></label>
     <div className="rounded-xl border p-3 space-y-3">
      <p className="text-sm font-bold">Management review triggers</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={riskFlags.pricingUncertain} onChange={e=>setRiskFlags(p=>({...p,pricingUncertain:e.target.checked}))}/> Pricing remains uncertain</label>
      {riskFlags.pricingUncertain&&<textarea rows={2} value={riskFlags.pricingUncertaintyNotes} onChange={e=>setRiskFlags(p=>({...p,pricingUncertaintyNotes:e.target.value}))} placeholder="Explain the pricing uncertainty (at least 8 characters)." className="w-full rounded-lg border p-2 text-xs"/>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={riskFlags.technicalRiskUnresolved} onChange={e=>setRiskFlags(p=>({...p,technicalRiskUnresolved:e.target.checked}))}/> Technical risk remains unresolved</label>
      {riskFlags.technicalRiskUnresolved&&<textarea rows={2} value={riskFlags.technicalRiskNotes} onChange={e=>setRiskFlags(p=>({...p,technicalRiskNotes:e.target.value}))} placeholder="Describe the unresolved technical risk (at least 8 characters)." className="w-full rounded-lg border p-2 text-xs"/>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={riskFlags.unusualExpenditureRequired} onChange={e=>setRiskFlags(p=>({...p,unusualExpenditureRequired:e.target.checked}))}/> Unusual expenditure is required</label>
      {riskFlags.unusualExpenditureRequired&&<textarea rows={2} value={riskFlags.unusualExpenditureNotes} onChange={e=>setRiskFlags(p=>({...p,unusualExpenditureNotes:e.target.value}))} placeholder="Describe the unusual expenditure (at least 8 characters)." className="w-full rounded-lg border p-2 text-xs"/>}
     </div>
    </>}
    {canViewCommercials?<p className="text-xs text-[#6c6263]">For projects with no physical materials, set completenessConfirmed=true, noMaterialsRequired=true, and provide noMaterialsReason. For approved_catalogue, the SKU, supplier, unit cost and date must match the active D1 catalogue. For supplier_quote, include supplierQuoteRef and a current verification date. Material costs must be verified within 30 days. The system checks the 70% deposit against upfront cash costs. Internal costs are never shown to customers.</p>:<p className="text-xs text-amber-800">This role can prepare the customer-facing draft only. Finance or HYNOVA management must complete the confidential BOM, direct-cost and deposit-coverage assessment before the quotation can be issued.</p>}
    <p className="text-xs text-[#6c6263]">VAT is calculated at 16%. Run the request-bounded scope check first. It does not invent a bill of materials or price; staff must verify scope and enter approved customer prices.</p>
    <button disabled={!!busy||!scope.trim()||!hardware.trim()||!labour.trim()||!assessment||(canViewCommercials&&(!bomJson.trim()||!directCost.trim()||!upfrontCost.trim()))} onClick={()=>void createQuote()} className="rounded-xl bg-[#C01E25] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{busy==='create'?'Preparing…':'Prepare D1 quotation'}</button>
   </>}
  </section>
  <div className="space-y-4">{workflows.length===0?<p className="rounded-2xl border border-dashed p-8 text-center text-sm text-[#6c6263]">No project workflows yet.</p>:workflows.map(w=><article key={w.workflow_id} className="rounded-2xl border bg-white p-5 space-y-4">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-mono text-xs font-bold text-[#C01E25]">{w.quote_ref} · {w.lead_ref}</p><h3 className="mt-1 font-extrabold">{w.customer_name} — {w.requested_service}</h3><p className="text-xs text-[#6c6263]">{w.town}, {w.county}</p></div><span className="rounded-full bg-[#EEECEC] px-3 py-1 text-xs font-bold">{w.status.replaceAll('_',' ')}</span></div>
   <div className="rounded-xl bg-[#faf8f8] p-3 text-sm"><p>{w.project_scope}</p><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs"><span>Package / equipment: {money(w.hardware_subtotal_kes)}</span><span>Labour: {money(w.labour_kes)}</span><span>VAT: {money(w.vat_kes)}</span><strong>Total: {money(w.grand_total_kes)}</strong></div></div>
   <ProcurementPanel workflowId={w.workflow_id} status={w.status} />
   <div className="flex flex-wrap gap-2">
    {canViewCommercials&&<button disabled={!!busy} onClick={()=>void viewProfitability(w)} className="rounded-lg border px-3 py-2 text-xs font-bold">View internal profitability</button>}\n    {canViewCommercials&&<button disabled={!!busy} onClick={()=>void viewVersionHistory(w)} className="rounded-lg border px-3 py-2 text-xs font-bold">Quotation version history</button>}
    {canViewTechnicianBriefs&&w.technician_ref&&<button disabled={!!busy} onClick={()=>void viewTechnicianBrief(w)} className="rounded-lg border px-3 py-2 text-xs font-bold">View technician brief</button>}
    {canViewCommercials&&w.status==='QUOTE_DRAFT'&&w.bom_valid!==1&&<button disabled={!!busy||!bomJson.trim()||!directCost.trim()||!upfrontCost.trim()} onClick={()=>void reassessQuote(w)} className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50">Revalidate BOM and commercial costs</button>}
    {canApproveCommercialExceptions&&w.status==='QUOTE_DRAFT'&&w.management_approval_required===1&&!w.management_approved_by&&<button disabled={!!busy||!w.bom_valid} onClick={()=>{const reason=window.prompt('Management approval reason (required):');if(reason)void act(w.workflow_id,`/api/operations/project-workflows/${encodeURIComponent(w.workflow_id)}/commercial-approve`,{reason});}} className="rounded-lg border border-amber-400 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 disabled:opacity-50">Approve commercial exception (management)</button>}
    {w.status==='QUOTE_DRAFT'&&w.commercial_assessed_at&&w.bom_valid===1&&(!w.management_approval_required||!!w.management_approved_by)&&<button disabled={!!busy} onClick={()=>void act(w.workflow_id,`/api/operations/project-workflows/${encodeURIComponent(w.workflow_id)}/approve`,{})} className="rounded-lg bg-[#C01E25] px-4 py-2 text-xs font-bold text-white">Approve & issue quote</button>}
    {['QUOTE_DRAFT','QUOTE_APPROVED','CUSTOMER_ACCEPTED'].includes(w.status)&&<button disabled={!!busy} onClick={()=>void downloadPdf(w)} className="rounded-lg border px-4 py-2 text-xs font-bold">Generate quote PDF</button>}
    {w.status==='CUSTOMER_ACCEPTED'&&technicians.length>0&&<div className="grid w-full gap-2 sm:grid-cols-4">
     <select value={assign[w.workflow_id]?.technicianRef||''} onChange={e=>setAssign(p=>({...p,[w.workflow_id]:{...(p[w.workflow_id]||{level:'PROFESSIONAL',hours:'8'}),technicianRef:e.target.value}}))} className="rounded-lg border p-2 text-xs"><option value="">Choose active technician</option>{technicians.map(t=><option key={t.technicianId} value={t.technicianId}>{t.fullName}</option>)}</select>
     <select value={assign[w.workflow_id]?.level||'PROFESSIONAL'} onChange={e=>setAssign(p=>({...p,[w.workflow_id]:{...(p[w.workflow_id]||{technicianRef:'',hours:'8'}),level:e.target.value}}))} className="rounded-lg border p-2 text-xs"><option value="ASSOCIATE">HYNOVA Associate</option><option value="PROFESSIONAL">HYNOVA Professional</option><option value="SPECIALIST">HYNOVA Specialist</option></select>
     <input type="number" min="0.5" step="0.5" value={assign[w.workflow_id]?.hours||'8'} onChange={e=>setAssign(p=>({...p,[w.workflow_id]:{...(p[w.workflow_id]||{technicianRef:'',level:'PROFESSIONAL'}),hours:e.target.value}}))} className="rounded-lg border p-2 text-xs" aria-label="Approved technician hours"/>
     <button disabled={!!busy||!assign[w.workflow_id]?.technicianRef} onClick={()=>void assignTech(w)} className="rounded-lg bg-[#C01E25] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Assign technician</button>
    </div>}
    {w.status==='CUSTOMER_ACCEPTED'&&technicians.length===0&&<p className="text-xs text-amber-800">No active HYNOVA technician records are available. Approve and register a technician before assignment.</p>}
    {w.status==='TECHNICIAN_ASSIGNED'&&<button disabled={!!busy} onClick={()=>void act(w.workflow_id,`/api/operations/project-workflows/${encodeURIComponent(w.workflow_id)}/start`,{})} className="rounded-lg bg-[#C01E25] px-4 py-2 text-xs font-bold text-white">Mark work started</button>}
    {w.status==='IN_PROGRESS'&&<div className="grid w-full gap-2 sm:grid-cols-2"><textarea rows={2} placeholder="Completion notes" value={completion[w.workflow_id]?.notes||''} onChange={e=>setCompletion(p=>({...p,[w.workflow_id]:{...(p[w.workflow_id]||{url:'',description:''}),notes:e.target.value}}))} className="rounded-lg border p-2 text-xs"/><input type="url" placeholder="HTTPS photo evidence URL" value={completion[w.workflow_id]?.url||''} onChange={e=>setCompletion(p=>({...p,[w.workflow_id]:{...(p[w.workflow_id]||{notes:'',description:''}),url:e.target.value}}))} className="rounded-lg border p-2 text-xs"/><input placeholder="Evidence description" value={completion[w.workflow_id]?.description||''} onChange={e=>setCompletion(p=>({...p,[w.workflow_id]:{...(p[w.workflow_id]||{notes:'',url:''}),description:e.target.value}}))} className="rounded-lg border p-2 text-xs"/><button disabled={!!busy||!(completion[w.workflow_id]?.notes||'').trim()||!(completion[w.workflow_id]?.url||'').startsWith('https://')||!(completion[w.workflow_id]?.description||'').trim()} onClick={()=>void submitCompletion(w)} className="rounded-lg bg-[#C01E25] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Submit completion for customer sign-off</button></div>}
   </div>
   {technicianBriefs[w.workflow_id]&&<div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs space-y-1"><div className="flex items-center justify-between"><p className="font-extrabold">Technician brief — customer and installation details only</p><button onClick={()=>window.print()} className="rounded border px-2 py-1 font-bold">Print</button></div><p>Customer: {technicianBriefs[w.workflow_id].customerName} · {technicianBriefs[w.workflow_id].customerPhone}</p><p>Site: {technicianBriefs[w.workflow_id].town}, {technicianBriefs[w.workflow_id].county}</p><p>Service: {technicianBriefs[w.workflow_id].requestedService}</p><p>Assigned technician: {technicianBriefs[w.workflow_id].technicianName} ({technicianBriefs[w.workflow_id].technicianLevel}) · Approved hours: {technicianBriefs[w.workflow_id].approvedHours}</p><p className="font-bold">Approved scope</p><p>{technicianBriefs[w.workflow_id].projectScope}</p><p className="font-bold">Materials / equipment to install</p>{technicianBriefs[w.workflow_id].items?.length?technicianBriefs[w.workflow_id].items.map((item:any,index:number)=><p key={index}>{item.quantity} {item.unit} — {item.name} ({item.sku})</p>):<p>{technicianBriefs[w.workflow_id].noMaterialsReason||'No material items recorded.'}</p>}</div>}
   {profitability[w.workflow_id]&&<div className="rounded-xl border border-[#BB0D15]/20 bg-[#faf8f8] p-3 text-xs space-y-1"><p className="font-extrabold">Confidential internal profitability — management / Finance only</p><p>Quotation version: v{profitability[w.workflow_id].quote_version||1}</p><p>Direct cost: {money(profitability[w.workflow_id].direct_cost_kes)}</p><p>Upfront cash requirement: {money(profitability[w.workflow_id].upfront_cost_kes)}</p><p>Contribution: {money(profitability[w.workflow_id].contribution_kes)} ({(Number(profitability[w.workflow_id].contribution_margin_bps||0)/100).toFixed(2)}%)</p><p>Pricing basis: {profitability[w.workflow_id].pricing_mode==='published_fixed'?'Published fixed price':'Cost-plus'}</p><p>Recommended customer subtotal: {money(profitability[w.workflow_id].recommended_subtotal_kes)}</p><p>Approved markup: {(Number(profitability[w.workflow_id].markup_bps||0)/100).toFixed(2)}%</p><p>Deposit / balance: {money(profitability[w.workflow_id].deposit_required_kes)} / {money(profitability[w.workflow_id].balance_due_kes)}</p><p>BOM valid: {profitability[w.workflow_id].bom_valid?'Yes':'No'} · Management approval required: {profitability[w.workflow_id].management_approval_required?'Yes':'No'}</p>{profitability[w.workflow_id].riskFlags?.pricingUncertain&&<p>Pricing uncertainty: {profitability[w.workflow_id].riskFlags.pricingUncertaintyNotes}</p>}{profitability[w.workflow_id].riskFlags?.technicalRiskUnresolved&&<p>Unresolved technical risk: {profitability[w.workflow_id].riskFlags.technicalRiskNotes}</p>}{profitability[w.workflow_id].riskFlags?.unusualExpenditureRequired&&<p>Unusual expenditure: {profitability[w.workflow_id].riskFlags.unusualExpenditureNotes}</p>}{profitability[w.workflow_id].management_approval_reason&&<p>Approval reason: {profitability[w.workflow_id].management_approval_reason}</p>}<p className="font-bold">Internal BOM cost detail</p>{profitability[w.workflow_id].bom?.lines?.length?profitability[w.workflow_id].bom.lines.map((item:any,index:number)=><p key={index}>{item.quantity} × {item.name} ({item.sku}) · {item.supplier} · {money(item.unitCostKes)} each · {money(Number(item.quantity)*Number(item.unitCostKes))} line cost</p>):<p>{profitability[w.workflow_id].bom?.noMaterialsReason||'No physical materials declared.'}</p>}</div>}{versionHistory[w.workflow_id]&&<div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs space-y-1"><p className="font-extrabold">Quotation version history · current v{versionHistory[w.workflow_id].currentVersion}</p>{versionHistory[w.workflow_id].history?.length?versionHistory[w.workflow_id].history.map((entry:any)=><div key={entry.version_number} className="border-t border-violet-200 pt-2"><p className="font-bold">Version v{entry.version_number} · {entry.created_at}</p><p>Change reason: {entry.change_reason}</p><p>Contribution: {money(entry.snapshot?.contributionKes)} · Margin: {(Number(entry.snapshot?.contributionMarginBps||0)/100).toFixed(2)}%</p></div>):<p>No prior revisions. Current quotation is version 1.</p>}</div>}
   {links[w.workflow_id]&&<div className="rounded-xl bg-emerald-50 p-3 text-xs"><p className="font-bold">Customer action link</p><a href={links[w.workflow_id]} target="_blank" rel="noreferrer" className="break-all underline">{links[w.workflow_id]}</a><button onClick={()=>void navigator.clipboard.writeText(links[w.workflow_id])} className="ml-2 rounded border px-2 py-1">Copy</button></div>}
   {w.status==='AWAITING_CUSTOMER_CONFIRMATION'&&<p className="text-xs text-amber-800">Awaiting customer sign-off. The completion link is issued when work is submitted; keep it available to share with the customer.</p>}
   {w.status==='COMPLETED'&&<div className="rounded-xl bg-emerald-50 p-3 text-sm"><p className="font-bold">Customer confirmed completion</p><p>Technician payout calculated: {money(w.technician_payout_kes||0)}</p><p>HYNOVA platform fee: {money(w.platform_fee_kes||0)}</p><p className="text-xs">Payout status: {w.payout_status}. This is a calculation only; no money has been transferred.</p></div>}
  </article>)}</div>
 </section>;
};
