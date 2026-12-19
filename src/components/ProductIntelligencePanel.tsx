import React,{useState} from 'react';
import {getApiUrl,getAuthHeaders} from '../services/apiConfig';

type Citation={title:string;url:string;sourceId?:string};
type Research={sessionId:string;answer:string;citations:Citation[];researchStatus:string};
type MarketObservation={observation_id:string;listed_price_kes:number;vat_basis:string;observed_on:string;availability_claim:string|null;terms_claim:string|null;status:string;source_title:string;source_url:string;supplier_name:string|null;candidate_status:string|null};

async function request<T>(path:string,method='GET',body?:unknown):Promise<T>{
 const headers=await getAuthHeaders();
 const response=await fetch(getApiUrl(path),{method,credentials:'include',headers,...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json() as T & {success?:boolean;error?:string};
 if(!response.ok||!data.success)throw new Error(data.error||'Product intelligence request failed.');
 return data;
}

export const ProductIntelligencePanel:React.FC=()=>{
 const [sku,setSku]=useState('HYN-SKU-0005'),[query,setQuery]=useState('Compare manufacturer specifications and public Kenyan market listings. Identify camera compatibility, storage, cabling, power and site-survey dependencies. Do not treat listings as supplier quotes.');
 const [loading,setLoading]=useState(false),[error,setError]=useState(''),[research,setResearch]=useState<Research|null>(null),[observations,setObservations]=useState<MarketObservation[]>([]),[bom,setBom]=useState<any>(null),[validation,setValidation]=useState<any>(null);
 const run=async(action:()=>Promise<void>)=>{setLoading(true);setError('');try{await action();}catch(e){setError(e instanceof Error?e.message:'Request failed.');}finally{setLoading(false);}};
 const search=()=>void run(async()=>{
  const result=await request<Research & {success:boolean}>('/api/operations/product-intelligence/research','POST',{hynovaSku:sku,query,stakeholderType:'MANAGEMENT'});
  setResearch(result);
 });
 const loadPrices=()=>void run(async()=>{
  const result=await request<{success:boolean;observations:MarketObservation[]}>('/api/operations/product-intelligence/market-prices/'+encodeURIComponent(sku));
  setObservations(result.observations||[]);
 });
 const loadBom=()=>void run(async()=>{
  const result=await request<{success:boolean;templates:any[]}>('/api/operations/product-intelligence/bom-templates/IP-CCTV-4CH-INITIAL');
  const current=result.templates?.[0]||null;setBom(current);setValidation(null);
 });
 const validateBom=()=>void run(async()=>{
  if(!bom?.template_id)throw new Error('Load a BOM template first.');
  const result=await request<any>('/api/operations/product-intelligence/bom-templates/'+encodeURIComponent(bom.template_id)+'/validate','POST',{});
  setValidation(result);
 });
 return <details className="rounded-2xl border border-[#E7D7D5] bg-white p-5">
  <summary className="cursor-pointer font-extrabold">Product & Kenya market intelligence <span className="ml-2 text-xs font-normal text-[#6C5A5D]">research stays unreviewed until a person checks the evidence</span></summary>
  <div className="mt-4 space-y-4">
   <p className="text-sm text-[#5C4D50]">Grounded findings retain source links and dates. Public listing prices are market estimates only; supplier approval, verified acquisition costs, quotation changes and purchasing remain separate human decisions.</p>
   <label className="block text-sm font-bold">HYNOVA SKU
    <input value={sku} onChange={e=>setSku(e.target.value.toUpperCase())} className="mt-1 block w-full rounded-lg border p-2 font-mono" maxLength={40}/>
   </label>
   <label className="block text-sm font-bold">Research question
    <textarea value={query} onChange={e=>setQuery(e.target.value)} className="mt-1 block min-h-24 w-full rounded-lg border p-2 font-normal" maxLength={1800}/>
   </label>
   <div className="flex flex-wrap gap-2">
    <button disabled={loading||!sku||query.trim().length<8} onClick={search} className="rounded-lg bg-[#B51E25] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{loading?'Working…':'Research with cited sources'}</button>
    <button disabled={loading||!sku} onClick={loadPrices} className="rounded-lg border px-4 py-2 text-sm font-bold disabled:opacity-50">Show dated market estimates</button>
    <button disabled={loading} onClick={loadBom} className="rounded-lg border px-4 py-2 text-sm font-bold disabled:opacity-50">Load 4-channel CCTV draft BOM</button>
   </div>
   {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
   {research&&<article className="rounded-xl bg-[#FAF7F6] p-4">
    <div className="mb-2 text-xs font-bold uppercase tracking-wide text-[#785D5D]">Research status: {research.researchStatus}</div>
    <p className="whitespace-pre-wrap text-sm">{research.answer}</p>
    <h4 className="mt-3 text-sm font-bold">Cited sources</h4>
    <ul className="list-inside list-disc text-sm">{research.citations.map(c=><li key={c.url}><a className="text-blue-700 underline" href={c.url} target="_blank" rel="noopener noreferrer">{c.title}</a>{c.sourceId&&<span className="ml-2 text-xs text-gray-600">source recorded</span>}</li>)}</ul>
    <p className="mt-2 text-xs text-[#6C5A5D]">AI research is unreviewed. No quotation, supplier approval or acquisition cost was changed.</p>
   </article>}
   {!!observations.length&&<section className="rounded-xl border p-4">
    <h4 className="font-bold">Public market listings — research estimates only</h4>
    <ul className="mt-2 space-y-2">{observations.map(o=><li key={o.observation_id} className="border-b pb-2 text-sm">
     <a href={o.source_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline">{o.source_title}</a>
     <div>KES {Number(o.listed_price_kes).toLocaleString('en-KE')} · VAT {o.vat_basis} · observed {o.observed_on}</div>
     <div>{o.supplier_name||'Seller not linked'} · {o.candidate_status||'candidate status unavailable'} · {o.availability_claim||'availability not stated'}</div>
     {o.terms_claim&&<div>{o.terms_claim}</div>}
     <div className="text-xs font-bold text-amber-800">Not a supplier quote or approved acquisition cost.</div>
    </li>)}</ul>
   </section>}
   {bom&&<section className="rounded-xl border p-4">
    <h4 className="font-bold">{bom.title} — {bom.status}</h4>
    <ul className="mt-2 list-inside list-disc text-sm">{(bom.lines||[]).map((line:any)=><li key={line.line_id}>{line.component_description}{line.quantity!==null&&line.quantity!==undefined?' × '+line.quantity:''}{line.quantity_rule?' — '+line.quantity_rule:''}{line.unresolved_reason?' — '+line.unresolved_reason:''}</li>)}</ul>
    <button disabled={loading} onClick={validateBom} className="mt-3 rounded-lg border px-3 py-2 text-sm font-bold">Validate draft</button>
    {validation&&<div className="mt-2 text-sm"><strong>{validation.valid?'Validation passed':'Incomplete — not procurement-ready'}</strong>{validation.issues?.length>0&&<ul className="list-inside list-disc">{validation.issues.map((x:string,i:number)=><li key={i}>{x}</li>)}</ul>}</div>}
   </section>}
  </div>
 </details>;
};
