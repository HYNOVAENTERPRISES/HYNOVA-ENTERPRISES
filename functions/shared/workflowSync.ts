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
  entityType: 'lead' | 'technician_application' | 'quote' | 'job';
  entityId: string;
  previousStage: string;
  newStage: string;
  actorUserId: string;
  portalUrl: string;
  title: string;
  createdAt: string;
}

const PROJECTS_DATA_SOURCE = '44396fa1-37f7-81d1-ae1a-000ba833de5e';
const NOTION_VERSION = '2025-09-03';

const rolesForEvent = (event: WorkflowStageEvent): string[] => {
  if (event.entityType === 'lead') {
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
  const roles = rolesForEvent(event);
  const placeholders = roles.map(() => '?').join(',');
  const recipients = await env.DB.prepare(`
    SELECT DISTINCT u.user_id,u.email,u.display_name,tm.role
    FROM tenant_memberships tm
    JOIN users u ON u.user_id=tm.user_id
    WHERE tm.tenant_id=? AND tm.status='active' AND tm.role IN (${placeholders})
  `).bind(event.tenantId,...roles).all<{user_id:string;email:string|null;display_name:string|null;role:string}>();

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

  let emailStatus: 'sent' | 'skipped' | 'failed' = 'skipped';
  let emailError = '';
  if (env.RESEND_API_KEY && env.RESEND_FROM_EMAIL && recipients.results.some(row => row.email)) {
    try {
      for (const recipient of recipients.results.filter(row => row.email)) {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: env.RESEND_FROM_EMAIL,
            to: [recipient.email],
            subject: '[HYNOVA] ' + event.entityType.replace('_',' ') + ' moved to ' + event.newStage,
            html: '<div style="font-family:Arial,sans-serif;color:#2d2d2d;max-width:600px"><div style="background:#2d2d2d;color:#fff;padding:20px"><strong style="color:#e6a4a7">HYNOVA ENTERPRISES</strong><h2>Workflow update</h2></div><div style="padding:20px"><p><strong>' + event.title.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]||c)) + '</strong></p><p>' + event.previousStage + ' → <strong>' + event.newStage + '</strong></p><p>A HYNOVA team member updated this record.</p><p><a href="' + event.portalUrl + '">Open HYNOVA Staff Portal</a></p><p style="color:#777;font-size:12px">LIMITLESS ACCESS</p></div></div>'
          })
        });
        if (!response.ok) throw new Error('Resend delivery failed: ' + (await response.text()).slice(0,300));
      }
      emailStatus = 'sent';
    } catch (error) {
      emailStatus = 'failed';
      emailError = error instanceof Error ? error.message : 'Email delivery failed.';
    }
  }

  let notionStatus: 'synced' | 'skipped' | 'failed' = 'skipped';
  let notionError = '';
  try {
    notionStatus = await syncProjectStageToNotion(env,event);
  } catch (error) {
    notionStatus = 'failed';
    notionError = error instanceof Error ? error.message : 'Notion sync failed.';
    console.error('HYNOVA Notion project sync failed:', event.eventId, notionError);
  }
  const errors = [emailError,notionError].filter(Boolean).join(' | ');
  await env.DB.prepare("UPDATE workflow_event_outbox SET email_status=?,notion_status=?,attempts=attempts+1,processed_at=?,last_error=? WHERE event_id=?")
    .bind(emailStatus,notionStatus,new Date().toISOString(),errors ? errors.slice(0,1000) : null,event.eventId).run();
};
