import React,{useCallback,useEffect,useState} from 'react';
import {getApiUrl,getAuthHeaders} from '../services/apiConfig';

type Survey={survey_id:string;status:string;scheduled_for:string|null;surveyed_at:string|null;site_address:string;site_description:string|null;technical_risks:any[];unresolved_questions:any[]};
const ask=(label:string,initial='')=>window.prompt(label,initial)?.trim()||'';
async function call(path:string,method='GET',body?:unknown){
 const response=await fetch(getApiUrl(path),{method,credentials:'include',headers:{...(body?{'Content-Type':'application/json'}:{}),...await getAuthHeaders()},...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json() as any;if(!response.ok||!data.success)throw new Error(data.error||'Site survey action failed.');return data;
}
const jsonPrompt=(label:string,initial:string)=>{const raw=ask(label,initial);if(!raw)throw new Error('Survey field is required. Enter an empty JSON object/list only when the surveyor confirmed no findings.');try{return JSON.parse(raw);}catch{throw new Error(label+' must be valid JSON.');}};
export const LeadSiteSurveyPanel:React.FC<{leadRef:string}>=({leadRef})=>{
 const [surveys,setSurveys]=useState<Survey[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const refresh=useCallback(async()=>{try{const d=await call('/api/operations/lead-enquiries/'+encodeURIComponent(leadRef)+'/site-surveys');setSurveys(d.siteSurveys||[]);}catch(e){setError(e instanceof Error?e.message:'Could not load site surveys.');}},[leadRef]);
 useEffect(()=>{void refresh();},[refresh]);
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');try{await fn();await refresh();}catch(e){setError(e instanceof Error?e.message:'Site survey action failed.');}finally{setBusy(false);}};
 const schedule=()=>void run(async()=>{
  const siteAddress=ask('Site address');if(!siteAddress)return;const scheduledFor=ask('Scheduled date/time (ISO or local date)');if(!scheduledFor)return;
  await call('/api/operations/lead-enquiries/'+encodeURIComponent(leadRef)+'/site-surveys','POST',{status:'SCHEDULED',siteAddress,scheduledFor});
 });
 const complete=()=>void run(async()=>{
  const siteAddress=ask('Verified site address');if(!siteAddress)return;
  const propertyType=ask('Observed property type (do not infer)');if(!propertyType)return;
  const siteDescription=ask('Surveyed site description (at least 20 characters)');if(!siteDescription)return;
  const measurements=jsonPrompt('Observed measurements JSON (use {} only if none apply)','{}');
  const siteConditions=jsonPrompt('Observed site conditions JSON','{}');
  const compatibilityFindings=jsonPrompt('Product/system compatibility findings JSON list','[]');
  const materialsToConfirm=jsonPrompt('Materials to confirm against catalogue JSON list','[]');
  const technicalRisks=jsonPrompt('Technical risks JSON list (enter [] only if none found)','[]');
  const unresolvedQuestions=jsonPrompt('Unresolved questions JSON list (enter [] only if none remain)','[]');
  const evidence=jsonPrompt('HTTPS evidence JSON list. Each item: {"url":"https://…","description":"…"}','[]');
  await call('/api/operations/lead-enquiries/'+encodeURIComponent(leadRef)+'/site-surveys','POST',{status:'COMPLETED',siteAddress,propertyType,siteDescription,measurements,siteConditions,compatibilityFindings,materialsToConfirm,technicalRisks,unresolvedQuestions,evidence});
 });
 return <details className="rounded-xl border p-3"><summary className="cursor-pointer text-xs font-bold">Site survey record · {surveys[0]?.status||'not recorded'}</summary><div className="mt-2 space-y-2 text-xs">
  {error&&<p role="alert" className="text-red-700">{error}</p>}
  {surveys.map(s=><p key={s.survey_id} className="rounded bg-slate-50 p-2">{s.status} · {s.site_address} · {s.surveyed_at||s.scheduled_for||'date not recorded'}{s.technical_risks?.length?' · '+s.technical_risks.length+' risk(s)':''}{s.unresolved_questions?.length?' · '+s.unresolved_questions.length+' unresolved question(s)':''}</p>)}
  <div className="flex flex-wrap gap-2"><button disabled={busy} onClick={schedule} className="rounded border px-2 py-1">Schedule survey</button><button disabled={busy} onClick={complete} className="rounded border px-2 py-1">Record completed survey with evidence</button></div>
 </div></details>;
};
