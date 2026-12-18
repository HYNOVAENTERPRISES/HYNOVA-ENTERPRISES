import React,{useCallback,useEffect,useState} from 'react';

type Approval={approval_type:string;decision:string;reason:string;evidence?:Record<string,unknown>};
type PurchaseOrder={purchase_order_id:string;po_number:string;status:string;supplier_id:string;subtotal_kes:number;vat_kes:number;total_kes:number;lines:Array<{po_line_id:string;sku:string;description:string;quantity_ordered:number;unit_of_measure:string;unit_cost_kes:number;line_total_kes:number}>};
type ProcurementRequest={procurement_request_id:string;request_ref:string;status:string;required_by:string|null;delivery_mode:string;estimated_upfront_cost_kes:number;approvals:Approval[]};
type Supplier={supplier_id:string;supplier_name:string;location:string|null};
type Material={receipt_line_id:string;sku:string;description:string;quantity_available:number};

async function api(path:string,method='GET',body?:unknown){
 const response=await fetch(path,{method,credentials:'include',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
 const data=await response.json() as any;
 if(!response.ok||!data.success)throw new Error(data.error||'Procurement request failed.');
 return data;
}
const ask=(label:string,initial='')=>window.prompt(label,initial)?.trim()||'';

export const ProcurementPanel:React.FC<{workflowId:string;status:string}>=(props)=>{
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [requests,setRequests]=useState<ProcurementRequest[]>([]),[suppliers,setSuppliers]=useState<Supplier[]>([]),[orders,setOrders]=useState<Record<string,PurchaseOrder[]>>({}),[materials,setMaterials]=useState<Material[]>([]);
 const load=useCallback(async()=>{
  try{
   const [req,sup,stock]=await Promise.all([
    api('/api/operations/project-workflows/'+encodeURIComponent(props.workflowId)+'/procurement-requests'),
    api('/api/operations/suppliers'),
    api('/api/operations/project-workflows/'+encodeURIComponent(props.workflowId)+'/material-inventory')
   ]);
   setRequests(req.requests||[]);setSuppliers(sup.suppliers||[]);setMaterials(stock.materials||[]);
   const poEntries=await Promise.all((req.requests||[]).map(async(r:ProcurementRequest)=>[r.procurement_request_id,(await api('/api/operations/procurement-requests/'+encodeURIComponent(r.procurement_request_id)+'/purchase-orders')).purchaseOrders||[]] as const));
   setOrders(Object.fromEntries(poEntries));
  }catch(e){setError(e instanceof Error?e.message:'Could not load procurement records.');}
 },[props.workflowId]);
 useEffect(()=>{if(open)void load();},[open,load]);
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');setMessage('');try{await fn();await load();setMessage('Saved. The approval and audit state has been refreshed.');}catch(e){setError(e instanceof Error?e.message:'Action failed.');}finally{setBusy(false);}};
 const createRequest=()=>void run(async()=>{
  const mode=ask('Delivery mode: DIRECT_TO_SITE, TECHNICIAN_COLLECTION, or CONSOLIDATE_THEN_DISPATCH','CONSOLIDATE_THEN_DISPATCH');
  if(!mode)return;
  const requiredBy=ask('Required by date (YYYY-MM-DD), optional');
  const deliveryAddress=ask('Delivery address or site notes');
  await api('/api/operations/project-workflows/'+encodeURIComponent(props.workflowId)+'/procurement-requests','POST',{deliveryMode:mode,requiredBy,deliveryAddress});
 });
 const decide=(r:ProcurementRequest,a:Approval)=>void run(async()=>{
  const reason=ask('Reason for '+a.approval_type+' approval (or use Cancel to stop)');
  if(!reason)return;
  await api('/api/operations/procurement-requests/'+encodeURIComponent(r.procurement_request_id)+'/approvals','POST',{approvalType:a.approval_type,decision:'APPROVED',reason,evidence:{}});
 });
 const preparePo=(r:ProcurementRequest)=>void run(async()=>{
  if(!suppliers.length)throw new Error('No approved supplier exists. Discover and obtain management approval for a supplier first.');
  const names=suppliers.map(s=>s.supplier_id+' — '+s.supplier_name).join('\n');
  const supplierId=ask('Enter an approved supplier ID:\n'+names);if(!supplierId)return;
  const vatText=ask('Enter the VAT amount from the supplier document (KES). Do not estimate it.','');
  if(!vatText)return;
  const evidence=ask('Supplier quote/invoice reference supporting VAT and PO terms');if(!evidence)return;
  await api('/api/operations/procurement-requests/'+encodeURIComponent(r.procurement_request_id)+'/purchase-orders','POST',{supplierId,vatKes:Number(vatText),vatEvidenceReference:evidence});
 });
 const approvePo=(po:PurchaseOrder)=>void run(async()=>{
  const reason=ask('Management PO approval reason (required)');if(!reason)return;
  await api('/api/operations/purchase-orders/'+encodeURIComponent(po.purchase_order_id)+'/approve','POST',{reason});
 });
 const recordReceipt=(po:PurchaseOrder)=>void run(async()=>{
  const receiptRef=ask('Unique delivery note / receipt reference');if(!receiptRef)return;
  const hint=po.lines.map(l=>({poLineId:l.po_line_id,quantityReceived:0,quantityAccepted:0,quantityRejected:0,specificationMatch:false}));
  const raw=ask('Receipt lines JSON. Enter actual quantities and specification checks; no quantities are prefilled as received.',JSON.stringify(hint));if(!raw)return;
  let lines:unknown;try{lines=JSON.parse(raw);}catch{throw new Error('Receipt lines must be valid JSON.');}
  const notes=ask('Discrepancy notes, if any');const evidence=ask('Delivery photo/document evidence reference, if available');
  await api('/api/operations/purchase-orders/'+encodeURIComponent(po.purchase_order_id)+'/goods-receipts','POST',{receiptRef,lines,discrepancyNotes:notes,evidenceReference:evidence});
 });
 const dispatch=()=>void run(async()=>{
  const available=materials.filter(m=>m.quantity_available>0);
  if(!available.length)throw new Error('No accepted, undispatched material is available for this project.');
  const raw=ask('Available accepted material lines:\n'+available.map(m=>m.receipt_line_id+' · '+m.sku+' · available '+m.quantity_available).join('\n')+'\nEnter dispatch lines JSON:');
  if(!raw)return;let lines:unknown;try{lines=JSON.parse(raw);}catch{throw new Error('Dispatch lines must be valid JSON.');}
  const dispatchRef=ask('Unique dispatch reference');if(!dispatchRef)return;
  const destination=ask('Delivery destination');if(!destination)return;
  const dispatchMethod=ask('Dispatch method: DIRECT_TO_SITE, TECHNICIAN_COLLECTION, or CONSOLIDATE_THEN_DISPATCH');if(!dispatchMethod)return;
  await api('/api/operations/project-workflows/'+encodeURIComponent(props.workflowId)+'/material-dispatches','POST',{dispatchRef,destination,dispatchMethod,lines});
 });
 return <section className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
  <button type="button" onClick={()=>setOpen(v=>!v)} aria-expanded={open} className="font-bold text-sm">Procurement & materials · {requests.length} request(s)</button>
  {open&&<div className="mt-3 space-y-3">
   <p className="text-xs text-slate-700">Purchases require separate technical, commercial and funding decisions, followed by management PO approval. A customer deposit is evidence only; it does not authorize a purchase.</p>
   {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{message&&<p role="status" className="text-sm text-emerald-800">{message}</p>}
   {['CUSTOMER_ACCEPTED','TECHNICIAN_ASSIGNED','IN_PROGRESS','AWAITING_CUSTOMER_CONFIRMATION','COMPLETED'].includes(props.status)&&<button disabled={busy} onClick={createRequest} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Create procurement request from accepted quote</button>}
   {requests.map(r=><article key={r.procurement_request_id} className="rounded-lg border bg-white p-3 space-y-2">
    <p className="font-bold text-sm">{r.request_ref} · {r.status}</p><p className="text-xs">Estimated materials upfront: KSh {Number(r.estimated_upfront_cost_kes).toLocaleString()} · {r.delivery_mode} · due {r.required_by||'not set'}</p>
    <div className="grid gap-2 sm:grid-cols-3">{r.approvals?.map(a=><div key={a.approval_type} className="rounded border p-2 text-xs"><p className="font-bold">{a.approval_type}: {a.decision}</p>{a.decision==='PENDING'&&r.status==='PENDING_APPROVAL'&&<button disabled={busy} onClick={()=>decide(r,a)} className="mt-1 rounded border px-2 py-1">Record approval decision</button>}</div>)}</div>
    {r.status==='APPROVED'&&<button disabled={busy} onClick={()=>preparePo(r)} className="rounded-lg border px-3 py-2 text-xs font-bold">Prepare supplier PO (management approval still required)</button>}
    {(orders[r.procurement_request_id]||[]).map(po=><div key={po.purchase_order_id} className="rounded border p-2 text-xs space-y-2"><p className="font-bold">{po.po_number} · {po.status} · KSh {Number(po.total_kes).toLocaleString()}</p><p>{po.lines.map(l=>l.quantity_ordered+' '+l.unit_of_measure+' '+l.description+' ('+l.sku+')').join(' · ')}</p>{po.status==='PENDING_APPROVAL'&&<button disabled={busy} onClick={()=>approvePo(po)} className="rounded border px-2 py-1">Management approve PO</button>}{['APPROVED','SENT','ACKNOWLEDGED','PARTIALLY_FULFILLED'].includes(po.status)&&<button disabled={busy} onClick={()=>recordReceipt(po)} className="rounded border px-2 py-1">Record goods receipt</button>}</div>)}
   </article>)}
   {materials.some(m=>m.quantity_available>0)&&<button disabled={busy} onClick={dispatch} className="rounded-lg border px-3 py-2 text-xs font-bold">Dispatch accepted materials</button>}
  </div>}
 </section>;
};
