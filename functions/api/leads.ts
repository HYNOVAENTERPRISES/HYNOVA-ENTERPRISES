interface Env { DB:D1Database; PLATFORM_ORGANIZATION_ID?:string; RESEND_API_KEY?:string; RESEND_FROM_EMAIL?:string; BUSINESS_NOTIFICATION_EMAIL?:string }
interface D1Statement { bind(...values:unknown[]):D1Statement; first<T=Record<string,unknown>>():Promise<T|null>; run():Promise<{success:boolean;meta:{changes:number}}> }
interface D1Database { prepare(query:string):D1Statement }
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const randomHex=(n=16)=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return Array.from(a,x=>x.toString(16).padStart(2,'0')).join('')};
const sha256=async(s:string)=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,'0')).join('')};
const services=['CCTV installation','Intruder alarm installation','Electric fencing','Razor wire installation','Automatic gate installation','Biometric access control','Video intercom installation','Solar and backup power systems','Structured network cabling','Google Business Profile setup','Website design and development'];
const sendEmail=async(env:Env,to:string,subject:string,html:string)=>{const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.RESEND_FROM_EMAIL,to:[to],subject,html})});if(!r.ok)throw new Error('Resend returned '+r.status)};
// Explicitly handle GET requests so a deployed route returns JSON 405 instead of an SPA HTML fallback.
export const onRequestGet=async()=>json({success:false,error:'Method not allowed. Use POST to submit an enquiry.'},405);

export const onRequestPost=async({request,env}:{request:Request;env:Env})=>{
 let b:Record<string,unknown>;try{const x:unknown=await request.json();if(!x||typeof x!=='object'||Array.isArray(x))return json({success:false,error:'Invalid request.'},400);b=x as Record<string,unknown>}catch{return json({success:false,error:'Invalid request.'},400)}
 const val=(k:string)=>typeof b[k]==='string'?(b[k] as string).trim():'';const name=val('name'),phone=val('phone'),email=val('email').toLowerCase(),service=val('service'),details=val('details'),county=val('county'),town=val('town'),consent=b.consent===true;
 if(val('website'))return json({success:true,leadRef:'received'},201);
 if(!name||name.length>120||!phone||phone.length>24||!services.includes(service)||details.length<8||details.length>2400||!county||county.length>100||!town||town.length>120||!consent||!email||email.length>160||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({success:false,error:'Please check your details and consent before submitting.'},400);
 if(!/^((\+?254)|0)?[17]\d{8}$/.test(phone.replace(/[\s-]/g,'')))return json({success:false,error:'Enter a valid Kenyan mobile number.'},400);
 const now=new Date().toISOString(),ms=Date.now(),ip=request.headers.get('CF-Connecting-IP')||'unknown',hash=await sha256('hynova-public-lead:'+ip),window=ms-900000;
 await env.DB.prepare('INSERT INTO public_lead_rate_limits(ip_hash,window_started_at,request_count) VALUES(?,?,1) ON CONFLICT(ip_hash) DO UPDATE SET request_count=CASE WHEN window_started_at<=? THEN 1 ELSE request_count+1 END,window_started_at=CASE WHEN window_started_at<=? THEN ? ELSE window_started_at END').bind(hash,ms,window,window,ms).run();
 const rate=await env.DB.prepare('SELECT request_count FROM public_lead_rate_limits WHERE ip_hash=?').bind(hash).first<{request_count:number}>();if((rate?.request_count||0)>5)return json({success:false,error:'Too many requests. Please try again in 15 minutes.'},429);
 const id='lead_'+randomHex(),ref='HYN-ENQ-'+new Date().getUTCFullYear()+'-'+randomHex(4).toUpperCase(),org=env.PLATFORM_ORGANIZATION_ID||null,configured=Boolean(env.RESEND_API_KEY&&env.RESEND_FROM_EMAIL&&env.BUSINESS_NOTIFICATION_EMAIL);
 await env.DB.prepare("INSERT INTO lead_enquiries(lead_id,lead_ref,organization_id,customer_name,customer_phone,customer_email,requested_service,customer_request,county,town,source,consent_to_contact,follow_up_status,email_notification_status,email_notification_error,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,'public-guided-discovery',1,'New',?,?,?,?)").bind(id,ref,org,name,phone,email,service,details,county,town,configured?'pending':'pending_configuration',configured?null:'Email notification configuration is incomplete.',now,now).run();
 let status=configured?'failed':'pending_configuration',error:string|null=null;
 if(configured){const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));const summary='<p><b>Reference:</b> '+esc(ref)+'</p><p><b>Name:</b> '+esc(name)+'</p><p><b>Phone:</b> '+esc(phone)+'</p><p><b>Email:</b> '+esc(email)+'</p><p><b>Service:</b> '+esc(service)+'</p><p><b>Location:</b> '+esc(town)+', '+esc(county)+'</p><p><b>Request:</b><br>'+esc(details).replace(/\n/g,'<br>')+'</p>';
  let business=false,customer=false;try{await sendEmail(env,env.BUSINESS_NOTIFICATION_EMAIL!, 'New HYNOVA enquiry '+ref,summary);business=true}catch(e){error=e instanceof Error?e.message:'Business notification failed'}
  try{await sendEmail(env,email,'We received your HYNOVA enquiry '+ref,'<p>Thank you for contacting HYNOVA Enterprises.</p><p>Your reference is <b>'+esc(ref)+'</b>. Our team will review your request and contact you about next steps. This is not a confirmed booking or final quotation.</p>');customer=true}catch(e){error=[error,e instanceof Error?e.message:'Customer acknowledgement failed'].filter(Boolean).join('; ')}
  status=business&&customer?'sent':business||customer?'partial':'failed';
  await env.DB.prepare('UPDATE lead_enquiries SET email_notification_status=?,email_notification_error=?,updated_at=? WHERE lead_id=?').bind(status,error,new Date().toISOString(),id).run();
 }
 return json({success:true,leadRef:ref,emailNotification:status},201)
};
