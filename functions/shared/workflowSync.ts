export interface WorkflowSyncDatabase {
  prepare(query: string): {
    bind(...values: unknown[]): {
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
      run(): Promise<{ meta: { changes: number } }>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
    };
  };
}

export interface WorkflowSyncEnv {
  DB: WorkflowSyncDatabase;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  NOTION_API_TOKEN?: string;
}

export interface WorkflowStageEvent {
  eventId: string;
  tenantId: string;
  organizationId: string;
  entityType: 'lead' | 'sales_lead' | 'technician_application' | 'quote' | 'job';
  entityId: string;
  previousStage: string;
  newStage: string;
  actorUserId: string;
  portalUrl: string;
  title: string;
  createdAt: string;
  externalRecipientEmail?: string | null;
  externalRecipientName?: string | null;
  externalAudience?: 'customer' | 'applicant' | null;
}

const PROJECTS_DATA_SOURCE = '44396fa1-37f7-81d1-ae1a-000ba833de5e';
const NOTION_VERSION = '2025-09-03';

const rolesForEvent = (event: WorkflowStageEvent): string[] => {
  if (event.entityType === 'lead' || event.entityType === 'sales_lead') {
    if (['Quote approval', 'Quote issued', 'Won'].includes(event.newStage)) return ['SALES', 'FINANCE', 'EXECUTIVE', 'OWNER', 'ADMIN'];
    return ['SALES', 'OWNER', 'ADMIN'];
  }
  if (event.entityType === 'technician_application') return ['OPERATIONS', 'OWNER', 'ADMIN'];
  if (event.entityType === 'quote') return ['SALES', 'FINANCE', 'EXECUTIVE', 'OWNER', 'ADMIN'];
  if (['Awaiting deposit'].includes(event.newStage)) return ['FINANCE', 'OPERATIONS', 'OWNER', 'ADMIN'];
  if (['Procurement'].includes(event.newStage)) return ['OPERATIONS', 'FINANCE', 'OWNER', 'ADMIN'];
  if (['Ready for dispatch', 'Scheduling'].includes(event.newStage)) return ['DISPATCH', 'OPERATIONS', 'OWNER', 'ADMIN'];
  if (['Installation', 'Testing', 'Handover', 'Completed', 'On hold'].includes(event.newStage)) return ['OPERATIONS', 'DISPATCH', 'EXECUTIVE', 'OWNER', 'ADMIN'];
  return ['OPERATIONS', 'OWNER', 'ADMIN'];
};

const escapeHtml = (value: string): string => value.replace(/[&<>"]/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[character] || character));

export const externalTemplateFor = (event: WorkflowStageEvent): {subject:string;heading:string;body:string}|null => {
  const stage = event.newStage;
  if (event.entityType === 'lead' || event.entityType === 'sales_lead') {
    const templates: Record<string,{subject:string;heading:string;body:string}> = {
      'Assigned': {subject:'Your HYNOVA enquiry has been assigned',heading:'Your enquiry is in progress',body:'A member of our team has been assigned to coordinate your enquiry. We will contact you with the next steps.'},
      'Survey booked': {subject:'Your HYNOVA site survey is booked',heading:'Site survey scheduled',body:'Your enquiry has progressed to a site survey. Our team will coordinate the appointment details with you.'},
      'Survey completed': {subject:'Your HYNOVA site survey is complete',heading:'Site survey completed',body:'Thank you for meeting with our team. We are reviewing the findings and preparing the next steps.'},
      'Quote issued': {subject:'Your HYNOVA quotation is ready',heading:'Quotation issued',body:'Your quotation is ready for review. Please use the secure communication channel provided by your HYNOVA representative if you have questions.'},
      'Won': {subject:'Thank you for choosing HYNOVA',heading:'Your project is moving forward',body:'Thank you for approving the proposed solution. Our team will coordinate the next steps, including the agreed deposit and project mobilisation.'},
      'Lost': {subject:'Update on your HYNOVA enquiry',heading:'Enquiry update',body:'Your enquiry has been closed at this time. If you would like to revisit the proposed solution, please contact our team.'}
    };
    return templates[stage] || null;
  }
  if (event.entityType === 'quote') {
    if(stage==='Quote issued')return {subject:'Your HYNOVA quotation is ready',heading:'Quotation issued',body:'Your quotation is ready for review. Please use the secure communication channel provided by your HYNOVA representative if you have questions.'};
    return null;
  }
  if (event.entityType === 'technician_application') {
    const templates: Record<string,{subject:string;heading:string;body:string}> = {
      'Received': {subject:'HYNOVA has received your application',heading:'Application received',body:'Thank you for applying to join the HYNOVA technician network. Our operations team will review your submission.'},
      'Documents verification': {subject:'HYNOVA application: document verification',heading:'Documents under verification',body:'Your application has progressed to document verification. Our team will contact you if additional information is required.'},
      'Technical assessment': {subject:'HYNOVA application: technical assessment',heading:'Technical assessment',body:'Your application has progressed to technical assessment. Our team will share any assessment arrangements directly.'},
      'Vetted': {subject:'HYNOVA technician network: vetting completed',heading:'Vetting completed',body:'Your vetting process has been completed. Our operations team will communicate the next onboarding steps.'},
      'Active': {subject:'Welcome to the HYNOVA technician network',heading:'Your network status is active',body:'Your technician network profile is now active. Please coordinate assignments through the authorised HYNOVA channels.'},
      'Rejected': {subject:'Update on your HYNOVA application',heading:'Application outcome',body:'Thank you for your interest in the HYNOVA technician network. We are unable to progress your application at this time.'}
    };
    return templates[stage] || null;
  }
  if (event.entityType === 'job') {
    const templates: Record<string,{subject:string;heading:string;body:string}> = {
      'Procurement': {subject:'HYNOVA deposit confirmed — project procurement begins',heading:'Mobilisation deposit confirmed',body:'We have verified the agreed mobilisation deposit. Our operations team is now preparing procurement for your approved project scope.'},
      'Ready for dispatch': {subject:'Your HYNOVA project is ready for dispatch',heading:'Project ready for dispatch',body:'The procurement and preparation stage is complete. Our team will coordinate the field schedule with you.'},
      'Scheduling': {subject:'Your HYNOVA project is being scheduled',heading:'Installation scheduling',body:'Our operations team is coordinating the installation schedule and will confirm the appointment details with you.'},
      'Installation': {subject:'Your HYNOVA installation is underway',heading:'Installation in progress',body:'The approved project has moved into installation. Our team will keep you informed as the work progresses.'},
      'Testing': {subject:'Your HYNOVA project is in testing',heading:'System testing and verification',body:'Installation activities have progressed to testing and verification. We will coordinate the handover once the checks are complete.'},
      'Handover': {subject:'Your HYNOVA project is ready for handover',heading:'Project handover',body:'The project has reached the handover stage. Our team will coordinate the completion review and sign-off.'},
      'Completed': {subject:'Your HYNOVA project has been completed',heading:'Project completed',body:'The project has been recorded as complete following the handover sign-off. Please retain your project reference for future service and maintenance requests.'}
    };
    return templates[stage] || null;
  }
  return null;
};

const notionRequest = async (token: string, path: string, method: string, body?: unknown): Promise<any> => {
  const response = await fetch('https://api.notion.com/v1' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json'
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error('Notion API ' + response.status + ': ' + JSON.stringify(payload).slice(0, 500));
  return payload;
};

const syncProjectStageToNotion = async (env: WorkflowSyncEnv, event: WorkflowStageEvent): Promise<'synced' | 'skipped'> => {
  if (event.entityType !== 'job') return 'skipped';
  if (!env.NOTION_API_TOKEN) throw new Error('NOTION_API_TOKEN is not configured in this Cloudflare environment.');

  const existing = await env.DB.prepare(
    'SELECT notion_page_id FROM notion_project_links WHERE organization_id=? AND portal_project_id=?'
  ).bind(event.organizationId, event.entityId).first<{ notion_page_id: string }>();

  const properties = {
    'Project': { title: [{ text: { content: event.title.slice(0, 180) || ('HYNOVA project ' + event.entityId) } }] },
    'Portal Project ID': { rich_text: [{ text: { content: event.entityId } }] },
    'Delivery Stage': { status: { name: event.newStage } },
    'Portal Record URL': { url: event.portalUrl },
    'Last Portal Sync': { date: { start: event.createdAt } },
    'Department': { multi_select: [{ name: 'Operations' }] }
  };

  let page: any;
  if (existing?.notion_page_id) {
    page = await notionRequest(env.NOTION_API_TOKEN, '/pages/' + encodeURIComponent(existing.notion_page_id), 'PATCH', { properties });
  } else {
    page = await notionRequest(env.NOTION_API_TOKEN, '/pages', 'POST', {
      parent: { data_source_id: PROJECTS_DATA_SOURCE },
      properties
    });
  }

  await notionRequest(env.NOTION_API_TOKEN, '/blocks/' + encodeURIComponent(String(page.id)) + '/children', 'PATCH', {
    children: [{
      object: 'block',
      type: 'paragraph',
      paragraph: {
        rich_text: [{
          type: 'text',
          text: { content: 'Portal update: ' + event.previousStage + ' → ' + event.newStage + ' · ' + event.createdAt + ' · Record ' + event.entityId }
        }]
      }
    }]
  });

  await env.DB.prepare(`
    INSERT INTO notion_project_links
      (organization_id,portal_project_id,notion_page_id,notion_url,last_synced_at,last_sync_status,last_sync_error,created_at,updated_at)
    VALUES (?,?,?,?,?,'synced',NULL,?,?)
    ON CONFLICT(organization_id,portal_project_id) DO UPDATE SET
      notion_page_id=excluded.notion_page_id,notion_url=excluded.notion_url,
      last_synced_at=excluded.last_synced_at,last_sync_status='synced',
      last_sync_error=NULL,updated_at=excluded.updated_at
  `).bind(event.organizationId,event.entityId,String(page.id),String(page.url||''),event.createdAt,event.createdAt,event.createdAt).run();
  return 'synced';
};

export const dispatchWorkflowStageEvent = async (env: WorkflowSyncEnv, event: WorkflowStageEvent): Promise<void> => {
  const prior = await env.DB.prepare("SELECT email_status,notion_status FROM workflow_event_outbox WHERE event_id=?").bind(event.eventId).first<{email_status:string;notion_status:string}>();
  const roles = rolesForEvent(event);
  const placeholders = roles.map(() => '?').join(',');
  const recipients = await env.DB.prepare(`
    SELECT DISTINCT u.user_id,u.email,u.display_name,tm.role
    FROM tenant_memberships tm
    JOIN users u ON u.user_id=tm.user_id
    WHERE tm.tenant_id=? AND tm.status='active' AND tm.role IN (${placeholders})
  `).bind(event.tenantId,...roles).all<{user_id:string;email:string|null;display_name:string|null;role:string}>();

  const inAppReceipt = await env.DB.prepare("SELECT status FROM workflow_delivery_receipts WHERE event_id=? AND channel='internal_in_app'").bind(event.eventId).first<{status:string}>();
  if (inAppReceipt?.status !== 'sent') {
  for (const recipient of recipients.results) {
    await env.DB.prepare(`
      INSERT INTO crm_notifications
        (notification_id,tenant_id,organization_id,recipient_user_id,notification_type,title,body,entity_type,entity_id,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)
    `).bind(
      'HYN-NTF-' + crypto.randomUUID(),event.tenantId,event.organizationId,recipient.user_id,
      'PIPELINE_STAGE_CHANGED',event.entityType.replace('_',' ') + ' moved to ' + event.newStage,
      event.title + ': ' + event.previousStage + ' → ' + event.newStage,
      event.entityType,event.entityId,event.createdAt
    ).run();
  }
  await env.DB.prepare("INSERT INTO workflow_delivery_receipts (event_id,channel,status,attempts,completed_at,updated_at) VALUES (?,'internal_in_app','sent',1,?,?) ON CONFLICT(event_id,channel) DO UPDATE SET status='sent',attempts=workflow_delivery_receipts.attempts+1,completed_at=excluded.completed_at,updated_at=excluded.updated_at")
    .bind(event.eventId,event.createdAt,event.createdAt).run();
  }

  const internalReceipt=await env.DB.prepare("SELECT status FROM workflow_delivery_receipts WHERE event_id=? AND channel='internal_email'").bind(event.eventId).first<{status:string}>();
  const externalReceipt=await env.DB.prepare("SELECT status FROM workflow_delivery_receipts WHERE event_id=? AND channel='external_email'").bind(event.eventId).first<{status:string}>();
  const legacyEmailAlreadySent=prior?.email_status==='sent'&&!internalReceipt&&!externalReceipt;
  let internalEmailStatus:'sent'|'skipped'|'failed'=internalReceipt?.status==='sent'||legacyEmailAlreadySent?'sent':'skipped';
  let externalEmailStatus:'sent'|'skipped'|'failed'=externalReceipt?.status==='sent'||legacyEmailAlreadySent?'sent':'skipped';
  let emailError='';
  const mailConfigured=Boolean(env.RESEND_API_KEY&&env.RESEND_FROM_EMAIL);
  if(mailConfigured&&!legacyEmailAlreadySent){
    if(internalReceipt?.status!=='sent'){
      try{
        const internalRecipients=recipients.results.filter(row=>row.email);
        for(const recipient of internalRecipients){
          const response=await fetch('https://api.resend.com/emails',{
            method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
            body:JSON.stringify({
              from:env.RESEND_FROM_EMAIL,to:[recipient.email],
              subject:'[HYNOVA] '+event.entityType.replace('_',' ')+' moved to '+event.newStage,
              html:'<div style="font-family:Arial,sans-serif;color:#2d2d2d;max-width:600px"><div style="background:#2d2d2d;color:#fff;padding:20px"><strong style="color:#e6a4a7">HYNOVA ENTERPRISES</strong><h2>Workflow update</h2></div><div style="padding:20px"><p><strong>'+escapeHtml(event.title)+'</strong></p><p>'+escapeHtml(event.previousStage)+' → <strong>'+escapeHtml(event.newStage)+'</strong></p><p>A HYNOVA team member updated this record.</p><p><a href="'+escapeHtml(event.portalUrl)+'">Open HYNOVA Staff Portal</a></p><p style="color:#777;font-size:12px">LIMITLESS ACCESS</p></div></div>'
            })
          });
          if(!response.ok)throw new Error('Internal Resend delivery failed: '+(await response.text()).slice(0,300));
        }
        internalEmailStatus=internalRecipients.length?'sent':'skipped';
        await env.DB.prepare("INSERT INTO workflow_delivery_receipts (event_id,channel,status,attempts,completed_at,updated_at) VALUES (?,'internal_email',?,1,?,?) ON CONFLICT(event_id,channel) DO UPDATE SET status=excluded.status,attempts=workflow_delivery_receipts.attempts+1,last_error=NULL,completed_at=excluded.completed_at,updated_at=excluded.updated_at")
          .bind(event.eventId,internalEmailStatus,event.createdAt,event.createdAt).run();
      }catch(error){
        internalEmailStatus='failed';emailError=error instanceof Error?error.message:'Internal email delivery failed.';
        await env.DB.prepare("INSERT INTO workflow_delivery_receipts (event_id,channel,status,attempts,last_error,updated_at) VALUES (?,'internal_email','failed',1,?,?) ON CONFLICT(event_id,channel) DO UPDATE SET status='failed',attempts=workflow_delivery_receipts.attempts+1,last_error=excluded.last_error,updated_at=excluded.updated_at")
          .bind(event.eventId,emailError,event.createdAt).run();
      }
    }
    const externalTemplate=externalTemplateFor(event);
    if(externalTemplate&&event.externalRecipientEmail&&event.externalAudience&&externalReceipt?.status!=='sent'){
      try{
        const greeting=event.externalRecipientName?'Hello '+escapeHtml(event.externalRecipientName)+',':'Hello,';
        const response=await fetch('https://api.resend.com/emails',{
          method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
          body:JSON.stringify({
            from:env.RESEND_FROM_EMAIL,to:[event.externalRecipientEmail],subject:externalTemplate.subject,
            html:'<div style="font-family:Arial,sans-serif;color:#2d2d2d;max-width:600px"><div style="background:#2d2d2d;color:#fff;padding:22px"><strong style="color:#e6a4a7">HYNOVA ENTERPRISES</strong><h2>'+externalTemplate.heading+'</h2></div><div style="padding:22px">'+greeting+'<p>'+externalTemplate.body+'</p><p>Reference: '+escapeHtml(event.entityId)+'</p><p>For assistance, reply to this email or contact the HYNOVA team.</p><p style="color:#777;font-size:12px">LIMITLESS ACCESS</p></div></div>'
          })
        });
        if(!response.ok)throw new Error('External '+event.externalAudience+' email delivery failed: '+(await response.text()).slice(0,300));
        externalEmailStatus='sent';
        await env.DB.prepare("INSERT INTO workflow_delivery_receipts (event_id,channel,status,attempts,completed_at,updated_at) VALUES (?,'external_email','sent',1,?,?) ON CONFLICT(event_id,channel) DO UPDATE SET status='sent',attempts=workflow_delivery_receipts.attempts+1,last_error=NULL,completed_at=excluded.completed_at,updated_at=excluded.updated_at")
          .bind(event.eventId,event.createdAt,event.createdAt).run();
      }catch(error){
        externalEmailStatus='failed';const message=error instanceof Error?error.message:'External email delivery failed.';emailError=[emailError,message].filter(Boolean).join(' | ');
        await env.DB.prepare("INSERT INTO workflow_delivery_receipts (event_id,channel,status,attempts,last_error,updated_at) VALUES (?,'external_email','failed',1,?,?) ON CONFLICT(event_id,channel) DO UPDATE SET status='failed',attempts=workflow_delivery_receipts.attempts+1,last_error=excluded.last_error,updated_at=excluded.updated_at")
          .bind(event.eventId,message,event.createdAt).run();
      }
    }
  }
  const emailStatus:'sent'|'skipped'|'failed'=
    internalEmailStatus==='failed'||externalEmailStatus==='failed'?'failed':
    internalEmailStatus==='sent'||externalEmailStatus==='sent'?'sent':'skipped';

  const notionReceipt=await env.DB.prepare("SELECT status FROM workflow_delivery_receipts WHERE event_id=? AND channel='notion_project'").bind(event.eventId).first<{status:string}>();
  let notionStatus:'synced'|'skipped'|'failed'|'pending'=
    notionReceipt?.status==='synced'||prior?.notion_status==='synced'?'synced':
    notionReceipt?.status==='skipped'||prior?.notion_status==='skipped'?'skipped':'pending';
  let notionError='';
  if(notionStatus==='pending'){
    try{
      notionStatus=await syncProjectStageToNotion(env,event);
      await env.DB.prepare("INSERT INTO workflow_delivery_receipts (event_id,channel,status,attempts,completed_at,updated_at) VALUES (?,'notion_project',?,1,?,?) ON CONFLICT(event_id,channel) DO UPDATE SET status=excluded.status,attempts=workflow_delivery_receipts.attempts+1,last_error=NULL,completed_at=excluded.completed_at,updated_at=excluded.updated_at")
        .bind(event.eventId,notionStatus,event.createdAt,event.createdAt).run();
    }catch(error){
      notionStatus='failed';notionError=error instanceof Error?error.message:'Notion sync failed.';
      await env.DB.prepare("INSERT INTO workflow_delivery_receipts (event_id,channel,status,attempts,last_error,updated_at) VALUES (?,'notion_project','failed',1,?,?) ON CONFLICT(event_id,channel) DO UPDATE SET status='failed',attempts=workflow_delivery_receipts.attempts+1,last_error=excluded.last_error,updated_at=excluded.updated_at")
        .bind(event.eventId,notionError,event.createdAt).run();
      console.error('HYNOVA Notion project sync failed:',event.eventId,notionError);
    }
  }
  const errors = [emailError,notionError].filter(Boolean).join(' | ');
  await env.DB.prepare("UPDATE workflow_event_outbox SET email_status=?,notion_status=?,attempts=attempts+1,processed_at=?,last_error=? WHERE event_id=?")
    .bind(emailStatus,notionStatus,new Date().toISOString(),errors ? errors.slice(0,1000) : null,event.eventId).run();
};
