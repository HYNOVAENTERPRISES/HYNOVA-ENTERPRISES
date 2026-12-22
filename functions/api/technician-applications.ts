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
    const emailNormalized=email;
    const findSubmissionApplication=()=>env.DB.prepare('SELECT application_ref,status,notification_status FROM technician_applications WHERE submission_key=?').bind(submissionKey).first<{application_ref:string;status:string;notification_status:string}>();
    const findIdentityApplication=()=>env.DB.prepare("SELECT application_ref,status,notification_status FROM technician_applications WHERE id_hash=? AND COALESCE(identity_review_status,'') <> 'DUPLICATE_PENDING_REVIEW' ORDER BY created_at ASC LIMIT 1").bind(identityHash).first<{application_ref:string;status:string;notification_status:string}>();
    const findEmailApplication=()=>env.DB.prepare('SELECT application_ref,status,notification_status FROM technician_applications WHERE email_normalized=? ORDER BY created_at ASC LIMIT 1').bind(emailNormalized).first<{application_ref:string;status:string;notification_status:string}>();
    const duplicateResponse=(existing:{application_ref:string;status:string;notification_status:string},reason:'identity'|'email')=>json({success:false,duplicate:true,applicationRef:existing.application_ref,status:existing.status,notificationStatus:existing.notification_status,message:reason==='identity'?'An application already exists for this identity document. Please keep the existing application reference below; you do not need to submit another application.':'An application already exists for this email address. Please keep the existing application reference below or contact HYNOVA support if you need to amend it.'},409);
    const duplicateIdentity=await findIdentityApplication();
    if(duplicateIdentity)return duplicateResponse(duplicateIdentity,'identity');
    const duplicateEmail=await findEmailApplication();
    if(duplicateEmail)return duplicateResponse(duplicateEmail,'email');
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
    try {
      await env.DB.prepare(`INSERT INTO technician_applications
        (application_id,application_ref,full_name,phone,email,county,town,specialties_json,application_json,status,created_at,updated_at,
         notification_status,notification_error,submission_key,email_normalized,id_type,id_hash,id_last4,id_country,identity_review_status,duplicate_of_application_ref)
        VALUES(?,?,?,?,?,?,?,?,?,'PENDING REVIEW',?,?,'pending_configuration',?,?,?,?,?,?,?,?,?)`)
        .bind(applicationId,applicationRef,fullName,phone,email,county,town,JSON.stringify(specialties),JSON.stringify(safe),now,now,
          (!env.RESEND_API_KEY||!env.BUSINESS_NOTIFICATION_EMAIL||!env.RESEND_FROM_EMAIL)?'Email notification provider is not configured.':null,
          submissionKey,emailNormalized,idType,identityHash,rawIdentity.slice(-4),idCountry,'NOT_REQUIRED',null).run();
    } catch (insertError) {
      const insertErrorMessage=insertError instanceof Error?insertError.message:String(insertError);
      if(!insertErrorMessage.includes('UNIQUE constraint failed'))throw insertError;
      const submissionMatch=await findSubmissionApplication();
      if(submissionMatch)return json({success:true,applicationRef:submissionMatch.application_ref,status:submissionMatch.status,notificationStatus:submissionMatch.notification_status,alreadySubmitted:true});
      const identityMatch=await findIdentityApplication();
      if(identityMatch)return duplicateResponse(identityMatch,'identity');
      const emailMatch=await findEmailApplication();
      if(emailMatch)return duplicateResponse(emailMatch,'email');
      throw insertError;
    }
    let notificationStatus='pending_configuration', businessEmailStatus='pending_configuration', customerEmailStatus='pending_configuration';
    if(env.RESEND_API_KEY&&env.BUSINESS_NOTIFICATION_EMAIL&&env.RESEND_FROM_EMAIL){
      const isCompany=applicantType==='COMPANY';
      const applicationLabel=isCompany?'Company Network Partner Application':'Individual Technician Network Application';
      const applicantLabel=isCompany?'Company representative':'Applicant';
      const companyName=typeof body.companyName==='string'?body.companyName.trim():'';
      const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]!));
      const details=[
        ['Application reference',applicationRef],
        ['Applicant type',isCompany?'Registered company':'Individual technician'],
        ...(isCompany?[['Registered company',companyName],['Registration number',typeof body.companyRegistrationNumber==='string'?body.companyRegistrationNumber:''],['KRA PIN',typeof body.companyKraPin==='string'?body.companyKraPin:''],['Years in operation',typeof body.companyYears==='string'?body.companyYears:''],['Team size',typeof body.companyTeamSize==='string'?body.companyTeamSize:''],['Company documents',Array.isArray(body.companyDocuments)?body.companyDocuments.join(', '):''],['Company services',Array.isArray(body.companyServices)?body.companyServices.join(', '):'']] as string[][]:[]),
        [applicantLabel,fullName],['Phone',phone],['Email',email],['Location',`${town}, ${county}`],['Trade skills',specialties.join(', ')||'Not specified'],['Review status','PENDING REVIEW']
      ];
      const summaryText=details.map(([label,value])=>`${label}: ${value}`).join('\n');
      const emailShell=(preheader:string,title:string,body:string)=>`<!doctype html><html><body style="margin:0;padding:26px 12px;background:#f6f3f3;font-family:Arial,Helvetica,sans-serif;color:#2d2d2d;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #eadfe0;border-radius:14px;overflow:hidden;"><tr><td style="height:6px;background:#bb0d15;font-size:0;line-height:0;">&nbsp;</td></tr><tr><td style="padding:20px 26px 18px;border-bottom:1px solid #f0e6e7;"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td width="48" height="48" align="center" valign="middle" style="width:48px;height:48px;"><img src="cid:hynova-brand-icon" width="44" height="44" alt="HYNOVA Enterprises" style="display:block;width:44px;height:44px;object-fit:contain;border:0;outline:none;text-decoration:none;" /></td><td style="padding-left:12px;"><div style="font-size:17px;line-height:1.2;font-weight:800;letter-spacing:.2px;color:#2d2d2d;">HYNOVA <span style="color:#bb0d15;">ENTERPRISES</span></div><div style="padding-top:4px;font-size:9px;letter-spacing:2px;font-weight:700;color:#777777;">LIMITLESS ACCESS</div></td></tr></table></td></tr><tr><td style="padding:26px 28px 28px;"><div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#8b7779;margin-bottom:8px;">${preheader}</div><h1 style="font-size:22px;line-height:1.3;color:#2d2d2d;margin:0 0 18px;">${title}</h1>${body}</td></tr><tr><td style="padding:16px 26px;background:#2d2d2d;color:#ffffff;font-size:12px;line-height:1.7;"><strong style="color:#ffffff;">HYNOVA ENTERPRISES</strong><br/><span style="color:#e7c9cb;">LIMITLESS ACCESS · Kenya</span><br/><span style="color:#ffffff;">0727 547 310 · </span><a href="https://hynovaenterprises.com" style="color:#BB0D15 !important;text-decoration:underline;font-weight:700;">hynovaenterprises.com</a></td></tr></table></body></html>`;
      const rowsHtml=details.map(([label,value])=>`<tr><td style="padding:11px 12px;border-bottom:1px solid #eeeeee;color:#716669;font-size:12px;width:38%;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:11px 12px;border-bottom:1px solid #eeeeee;color:#2d2d2d;font-size:13px;line-height:1.5;vertical-align:top;word-break:break-word;">${escapeHtml(value)}</td></tr>`).join('');
      const businessHtml=emailShell('New network application',`New ${isCompany?'company partner':'technician'} application`,`<p style="font-size:14px;line-height:1.6;color:#5c5556;margin:0 0 18px;">A new application has been submitted and is awaiting HYNOVA review.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #eeeeee;border-radius:8px;">${rowsHtml}</table><p style="margin:20px 0 0;padding:13px 15px;background:#fff5f5;border-radius:8px;color:#8f1016;font-size:13px;">Status: Pending review. Submission does not mean approval or confirmed engagement.</p>`);
      const applicantTitle=isCompany?'Company application received':'Technician application received';
      const applicantBody=`Hello ${escapeHtml(fullName)},<p style="font-size:14px;line-height:1.7;color:#514b4c;">Thank you. We have successfully received your ${isCompany?'company application to join the HYNOVA Network':'application to join the HYNOVA Technician Network'}.</p><div style="margin:20px 0;padding:18px;background:#faf5f5;border:1px solid #f0dddd;border-radius:10px;"><div style="font-size:11px;color:#716669;text-transform:uppercase;letter-spacing:1px;">Your application reference</div><div style="margin-top:8px;font-size:20px;font-weight:700;letter-spacing:.4px;color:#bb0d15;word-break:break-word;">${escapeHtml(applicationRef)}</div></div><div style="margin:18px 0;padding:15px 16px;background:#fff5f5;border-left:4px solid #bb0d15;border-radius:7px;"><strong style="display:block;margin-bottom:7px;color:#bb0d15;font-size:13px;">IMPORTANT: PLEASE DO NOT SUBMIT ANOTHER APPLICATION</strong><p style="margin:0;color:#514b4c;font-size:13px;line-height:1.65;">You are required to submit only one application. Multiple applications using the same identity document or email address will be recognised as duplicates and will not be processed separately. Submitting another application will not accelerate your review. Keep your application reference above. If you need to correct any information or have questions, contact HYNOVA Enterprises directly.</p></div><p style="font-size:14px;line-height:1.7;color:#514b4c;">Your application is now <strong>pending review</strong>. Our team will assess the information provided and contact you if clarification or supporting documents are required.</p><p style="font-size:13px;line-height:1.7;color:#716669;">Please note: submitting an application does not mean approval, appointment or confirmed work engagement.</p><p style="font-size:14px;line-height:1.6;margin-top:22px;">Kind regards,<br/><strong>HYNOVA Enterprises</strong></p>`;
      const applicantHtml=emailShell('Application confirmation',applicantTitle,applicantBody);
      const applicantText=`Hello ${fullName},\n\nThank you. We have successfully received your ${isCompany?'company application to join the HYNOVA Network':'application to join the HYNOVA Technician Network'}.\n\nAPPLICATION REFERENCE\n${applicationRef}\n\nIMPORTANT: PLEASE DO NOT SUBMIT ANOTHER APPLICATION. You are required to submit only one application. Multiple applications using the same identity document or email address will be recognised as duplicates and will not be processed separately. Submitting another application will not accelerate your review. Keep your application reference above. If you need to correct any information or have questions, contact HYNOVA Enterprises directly.\n\nYour application is pending review. Our team will assess the information provided and contact you if clarification or supporting documents are required.\n\nSubmitting an application does not mean approval, appointment or confirmed work engagement.\n\nKind regards,\nHYNOVA Enterprises\nLIMITLESS ACCESS`;
      const logoResponse=await fetch(new URL('/hynova-email-logo.webp',request.url));if(!logoResponse.ok)throw new Error('HYNOVA email logo could not be loaded.');const logoBytes=new Uint8Array(await logoResponse.arrayBuffer());let logoBinary='';for(const byte of logoBytes)logoBinary+=String.fromCharCode(byte);const logoBase64=btoa(logoBinary);
      const send=async(to:string,subject:string,textBody:string,htmlBody:string,suffix:string)=>{
        const sender=env.RESEND_FROM_EMAIL;
        if(!sender)throw new Error('Email sender is not configured.');
        const fromAddress=sender.match(/<([^>]+)>/)?.[1]||sender;
        const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`hynova-network-application-${applicationRef}-${suffix}`},body:JSON.stringify({from:`HYNOVA ENTERPRISES <${fromAddress}>`,to:[to],subject,text:textBody,html:htmlBody,attachments:[{filename:'hynova-email-logo.webp',content:logoBase64,content_type:'image/webp',content_id:'hynova-brand-icon'}]})});
        if(!res.ok)throw new Error(`Email provider returned HTTP ${res.status}.`);
      };
      const results=await Promise.allSettled([
        send(env.BUSINESS_NOTIFICATION_EMAIL,`New HYNOVA ${isCompany?'Company Network Partner':'Technician Network'} Application: ${applicationRef}`,summaryText,businessHtml,'business'),
        send(email,`HYNOVA ${isCompany?'Company Network':'Technician Network'} Application Received: ${applicationRef}`,applicantText,applicantHtml,'applicant')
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