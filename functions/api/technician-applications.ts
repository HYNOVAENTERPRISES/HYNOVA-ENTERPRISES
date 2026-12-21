interface Env {
  DB: D1Database;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  IDENTITY_HASH_KEY?: string;
  TECHNICIAN_APPLICATION_GLOBAL_DAILY_LIMIT?: string;
  RESEND_API_KEY?: string;
  BUSINESS_NOTIFICATION_EMAIL?: string;
  RESEND_FROM_EMAIL?: string;
}
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}
interface D1Database { prepare(query: string): D1Statement; }
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});
const randomHex = (bytes = 16): string => {
  const value = new Uint8Array(bytes); crypto.getRandomValues(value);
  return Array.from(value, b => b.toString(16).padStart(2, '0')).join('');
};
const sha256 = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
};
const hmacSha256 = async (secret: string, value: string): Promise<string> => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('');
};
const verifyTurnstile = async (token: string, secret: string, ip: string): Promise<boolean> => {
  if (!token || !secret) return false;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token, remoteip: ip })
    });
    const result = await response.json() as { success?: boolean };
    return response.ok && result.success === true;
  } catch { return false; }
};
const incrementLimit = async (env: Env, bucket: string, now: number, windowMs: number): Promise<number> => {
  await env.DB.prepare(`INSERT INTO technician_application_rate_limits (bucket_key,window_started_at,request_count,updated_at)
    VALUES (?, ?, 1, ?) ON CONFLICT(bucket_key) DO UPDATE SET
    request_count=CASE WHEN window_started_at<=? THEN 1 ELSE request_count+1 END,
    window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END,
    updated_at=excluded.updated_at`).bind(bucket,now,now,now-windowMs,now-windowMs).run();
  const row = await env.DB.prepare('SELECT request_count FROM technician_application_rate_limits WHERE bucket_key=?')
    .bind(bucket).first<{request_count:number}>();
  return row?.request_count || 0;
};
export const onRequestGet = async ({ env }: { env: Env }): Promise<Response> =>
  json({ success: true, turnstileSiteKey: env.TURNSTILE_SITE_KEY || '' });
export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  try {
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.website === 'string' && body.website.trim()) return json({ success: true, applicationRef: 'received' });
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const county = typeof body.county === 'string' ? body.county.trim() : '';
    const town = typeof body.town === 'string' ? body.town.trim() : '';
    const experience = Number(body.experienceYears);
    const summary = typeof body.experienceSummary === 'string' ? body.experienceSummary.trim() : '';
    const specialties = Array.isArray(body.specialties) ? body.specialties.filter((v): v is string => typeof v === 'string').slice(0,30) : [];
    const projectExperience = Array.isArray(body.projectExperience) ? body.projectExperience.filter((v): v is string => typeof v === 'string').slice(0,30) : [];
    if (!fullName || fullName.length>120) return json({success:false,error:'Enter your full legal name.'},400);
    if (!/^((\+?254)|0)?[17]\d{8}$/.test(phone.replace(/[\s-]/g,''))) return json({success:false,error:'Enter a valid Kenyan mobile number.'},400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>160) return json({success:false,error:'Enter a valid email address.'},400);
    if (!county || county.length>100 || !town || town.length>120) return json({success:false,error:'Choose your county and enter your town or area.'},400);
    if (!Number.isInteger(experience) || experience<0 || experience>60) return json({success:false,error:'Select your years of practical experience.'},400);
    if (specialties.length===0) return json({success:false,error:'Select at least one trade skill.'},400);
    if (projectExperience.length===0) return json({success:false,error:'Select at least one type of project you have worked on.'},400);
    if (summary.length>4000) return json({success:false,error:'Please shorten your project experience notes.'},400);
    if (body.privacyConsent!==true || body.termsAccepted!==true) return json({success:false,error:'Accept the professional commitments and privacy notice before submitting.'},400);
    const applicantType=body.applicantType==='COMPANY'?'COMPANY':body.applicantType==='INDIVIDUAL'?'INDIVIDUAL':'';
    if(!applicantType)return json({success:false,error:'Choose whether you are applying as an individual technician or a registered company.'},400);
    if(applicantType==='COMPANY'){
      const companyName=typeof body.companyName==='string'?body.companyName.trim():'';
      const registration=typeof body.companyRegistrationNumber==='string'?body.companyRegistrationNumber.trim():'';
      const documents=Array.isArray(body.companyDocuments)?body.companyDocuments.filter((v):v is string=>typeof v==='string'):[];
      if(!companyName||companyName.length>180||!registration||registration.length>100||documents.length===0)
        return json({success:false,error:'Company applications require the registered business name, registration number and selection of available statutory documents.'},400);
    }
    const ip=request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown';
    if (!await verifyTurnstile(typeof body.turnstileToken==='string'?body.turnstileToken:'',env.TURNSTILE_SECRET_KEY||'',ip))
      return json({success:false,error:'Security verification failed. Please complete the security check and try again.'},400);
    const idType=body.idType==='PASSPORT'?'PASSPORT':body.idType==='NATIONAL_ID'?'NATIONAL_ID':'';
    const idCountry=typeof body.idCountry==='string'?body.idCountry.trim().toUpperCase():'';
    const rawIdentity=typeof body.identityNumber==='string'?body.identityNumber.trim().toUpperCase().replace(/[\s-]/g,''):'';
    if(!env.IDENTITY_HASH_KEY||!idType||!idCountry||idCountry.length!==2||(idCountry==='KE'&&idType!=='NATIONAL_ID')||
      (idCountry!=='KE'&&idType!=='PASSPORT')||(idType==='NATIONAL_ID'&&!/^\d{7,9}$/.test(rawIdentity))||
      (idType==='PASSPORT'&&!/^[A-Z0-9]{6,12}$/.test(rawIdentity)))
      return json({success:false,error:'Enter a valid identity document type, issuing country and document number.'},400);
    const identityHash=await hmacSha256(env.IDENTITY_HASH_KEY,`hynova-technician-identity:v1:${idCountry}:${idType}:${rawIdentity}`);
    const submissionKey=typeof body.submissionKey==='string'?body.submissionKey.trim():'';
    if(!/^[A-Za-z0-9_-]{8,100}$/.test(submissionKey)) return json({success:false,error:'Your application session has expired. Please refresh the form and try again.'},400);
    const existing=await env.DB.prepare('SELECT application_ref,status,notification_status FROM technician_applications WHERE submission_key=?').bind(submissionKey).first<any>();
    if(existing)return json({success:true,applicationRef:existing.application_ref,status:existing.status,notificationStatus:existing.notification_status,alreadySubmitted:true});
    const duplicateIdentity=await env.DB.prepare('SELECT application_ref FROM technician_applications WHERE id_hash=? LIMIT 1').bind(identityHash).first<{application_ref:string}>();
    const emailNormalized=email;
    const duplicateEmail=await env.DB.prepare('SELECT application_ref FROM technician_applications WHERE email_normalized=? LIMIT 1').bind(emailNormalized).first<any>();
    if(duplicateEmail)return json({success:false,error:'An application already exists for this email address. Contact HYNOVA support if you need to amend it.'},409);
    const nowMs=Date.now(), ipHash=await sha256('hynova-technician-application-ip:'+ip), emailHash=await sha256('hynova-technician-application-email:'+emailNormalized);
    const phoneHash=await sha256('hynova-technician-application-phone:'+phone.replace(/[\\s-]/g,''));
    const limits=await Promise.all([
      incrementLimit(env,'ip-hour:'+ipHash,nowMs,3600000),incrementLimit(env,'ip-day:'+ipHash,nowMs,86400000),
      incrementLimit(env,'email-hour:'+emailHash,nowMs,3600000),incrementLimit(env,'phone-hour:'+phoneHash,nowMs,3600000),
      incrementLimit(env,'global-day:technician-applications',nowMs,86400000)
    ]);
    const globalLimit=Math.max(50,Math.min(5000,Number(env.TECHNICIAN_APPLICATION_GLOBAL_DAILY_LIMIT||500)));
    if(limits[0]>10||limits[1]>30||limits[2]>3||limits[3]>3||limits[4]>globalLimit)return json({success:false,error:'Application limit reached. Please try again later.'},429);
    const now=new Date().toISOString(), applicationId='hna_'+randomHex(16), applicationRef='HYN-TECH-'+new Date().getUTCFullYear()+'-'+randomHex(4).toUpperCase();
    const safe={...body,identityNumber:undefined,turnstileToken:undefined,submissionKey:undefined,website:undefined,privacyConsent:true,termsAccepted:true};
    await env.DB.prepare(`INSERT INTO technician_applications
      (application_id,application_ref,full_name,phone,email,county,town,specialties_json,application_json,status,created_at,updated_at,
       notification_status,notification_error,submission_key,email_normalized,id_type,id_hash,id_last4,id_country,identity_review_status,duplicate_of_application_ref)
      VALUES(?,?,?,?,?,?,?,?,?,'PENDING REVIEW',?,?,'pending_configuration',?,?,?,?,?,?,?,?,?)`)
      .bind(applicationId,applicationRef,fullName,phone,email,county,town,JSON.stringify(specialties),JSON.stringify(safe),now,now,
        (!env.RESEND_API_KEY||!env.BUSINESS_NOTIFICATION_EMAIL||!env.RESEND_FROM_EMAIL)?'Email notification provider is not configured.':null,
        submissionKey,emailNormalized,idType,identityHash,rawIdentity.slice(-4),idCountry,
        duplicateIdentity?'DUPLICATE_PENDING_REVIEW':'NOT_REQUIRED',duplicateIdentity?.application_ref||null).run();
    let notificationStatus='pending_configuration', businessEmailStatus='pending_configuration', customerEmailStatus='pending_configuration';
    if(env.RESEND_API_KEY&&env.BUSINESS_NOTIFICATION_EMAIL&&env.RESEND_FROM_EMAIL){
      const summaryText=`Application reference: ${applicationRef}\\nApplicant type: ${applicantType}\\nCompany: ${typeof body.companyName==='string'?body.companyName:'Not applicable'}\\nApplicant: ${fullName}\\nPhone: ${phone}\\nEmail: ${email}\\nLocation: ${town}, ${county}\\nSkills: ${specialties.join(', ')}\\nStatus: PENDING REVIEW`;
      const send=async(to:string,subject:string,text:string,suffix:string)=>{
        const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`hynova-technician-application-${applicationRef}-${suffix}`},body:JSON.stringify({from:env.RESEND_FROM_EMAIL,to:[to],subject,text})});
        if(!res.ok)throw new Error(`Email provider returned HTTP ${res.status}.`);
      };
      const results=await Promise.allSettled([
        send(env.BUSINESS_NOTIFICATION_EMAIL,`New HYNOVA Technician Application: ${applicationRef}`,summaryText,'business'),
        send(email,`HYNOVA Technician Application Received: ${applicationRef}`,`Hello ${fullName},\\n\\nWe received your application successfully. Your application reference is ${applicationRef}. Submission does not mean approval or confirmed engagement.\\n\\nKind regards,\\nHYNOVA Enterprises`,'applicant')
      ]);
      businessEmailStatus=results[0].status==='fulfilled'?'sent':'failed';
      customerEmailStatus=results[1].status==='fulfilled'?'sent':'failed';
      notificationStatus=businessEmailStatus==='sent'&&customerEmailStatus==='sent'?'sent':'failed';
    }
    const errors=notificationStatus==='failed'?'One or more application emails could not be sent.':null;
    await env.DB.prepare(`UPDATE technician_applications SET notification_status=?,notification_error=?,business_email_status=?,business_email_error=?,
      customer_email_status=?,customer_email_error=?,updated_at=? WHERE application_ref=?`)
      .bind(notificationStatus,errors,businessEmailStatus,errors,customerEmailStatus,errors,new Date().toISOString(),applicationRef).run();
    return json({success:true,applicationRef,status:'PENDING REVIEW',notificationStatus,businessEmailStatus,customerEmailStatus},201);
  } catch(error) {
    console.error('Technician application submission failed',error instanceof Error?error.message:'Unknown error');
    return json({success:false,error:'We could not submit your application right now. Please try again or contact HYNOVA.'},500);
  }
};