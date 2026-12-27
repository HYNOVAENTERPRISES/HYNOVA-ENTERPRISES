import type { WorkflowSyncDatabase } from './workflowSync';

export interface NotionTaskSyncEnv {
  DB: WorkflowSyncDatabase;
  NOTION_API_TOKEN?: string;
}

export interface PortalTask {
  taskId: string;
  organizationId: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  assignedToUserId: string | null;
  relatedCustomerId: string | null;
  relatedLeadRef: string | null;
  relatedContactId: string | null;
  completedAt: string | null;
  updatedAt: string;
}

const TASK_DATA_SOURCE = '44396fa1-37f7-81ca-a302-000b45dd418f';
const PROJECT_DATA_SOURCE = '44396fa1-37f7-81d1-ae1a-000ba833de5e';
const NOTION_VERSION = '2025-09-03';

const requestNotion = async (env: NotionTaskSyncEnv, path: string, method: string, body?: unknown): Promise<Record<string, unknown>> => {
  if (!env.NOTION_API_TOKEN) throw new Error('NOTION_API_TOKEN is not configured.');
  const response = await fetch('https://api.notion.com/v1' + path, {
    method,
    headers: { Authorization: 'Bearer ' + env.NOTION_API_TOKEN, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error('Notion API ' + response.status + ': ' + JSON.stringify(payload).slice(0, 400));
  return payload;
};

const notionStatus = (status: string): string => ({
  'Open':'To do', 'In Progress':'In progress', 'Waiting':'Blocked',
  'Completed':'Done', 'Cancelled':'Cancelled'
} as Record<string,string>)[status] || 'To do';

const portalStatus = (status: string): string => ({
  'To do':'Open', 'In progress':'In Progress', 'In review':'Waiting',
  'Blocked':'Waiting', 'Done':'Completed', 'Cancelled':'Cancelled'
} as Record<string,string>)[status] || 'Open';

export const enqueueNotionTaskSync = async (
  env: NotionTaskSyncEnv,
  task: PortalTask,
  operation: 'create' | 'update' | 'archive' = 'update'
): Promise<void> => {
  const now = new Date().toISOString();
  const mapped = await env.DB.prepare(
    'SELECT notion_page_id FROM notion_task_links WHERE organization_id=? AND portal_task_id=?'
  ).bind(task.organizationId, task.taskId).first<{notion_page_id:string}>();
  const eventId = 'HYN-TSYNC-' + crypto.randomUUID();
  const payload = JSON.stringify({ ...task, notionPageId: mapped?.notion_page_id || null });
  await env.DB.prepare(`
    INSERT INTO notion_task_sync_outbox
      (sync_event_id,organization_id,portal_task_id,notion_page_id,operation,payload_json,status,attempts,next_attempt_at,created_at)
    VALUES (?,?,?,?,?,?,'pending',0,?,?)
  `).bind(eventId,task.organizationId,task.taskId,mapped?.notion_page_id||null,operation,payload,now,now).run();
};

export const processNotionTaskSyncQueue = async (env: NotionTaskSyncEnv, limit = 20): Promise<{processed:number;failed:number;remaining:number}> => {
  const now = new Date().toISOString();
  const due = await env.DB.prepare(`
    SELECT sync_event_id,organization_id,portal_task_id,notion_page_id,operation,payload_json,attempts
    FROM notion_task_sync_outbox
    WHERE status IN ('pending','failed') AND next_attempt_at<=?
    ORDER BY created_at LIMIT ?
  `).bind(now,Math.max(1,Math.min(50,limit))).all<Record<string,unknown>>();
  let processed = 0;
  let failed = 0;
  for (const row of due.results) {
    const claimed = await env.DB.prepare(`
      UPDATE notion_task_sync_outbox SET status='processing'
      WHERE sync_event_id=? AND status IN ('pending','failed') AND next_attempt_at<=?
    `).bind(row.sync_event_id,now).run();
    if (!claimed.meta.changes) continue;
    try {
      const task = JSON.parse(String(row.payload_json)) as PortalTask & { notionPageId?:string|null };
      const existingPageId = String(row.notion_page_id || task.notionPageId || '');
      const status = notionStatus(task.status);
      const properties: Record<string,unknown> = {
        'Task': { title: [{ text: { content: task.title.slice(0,180) } }] },
        'Portal Task ID': { rich_text: [{ text: { content: task.taskId } }] },
        'Status': { status: { name: status } },
        'Priority': { select: { name: task.priority } },
        'Portal Record URL': { url: 'https://operations.hynovaenterprises.com/' },
        'Last Portal Sync': { date: { start: task.updatedAt } }
      };
      if (task.dueAt) properties['Due Date'] = { date: { start: task.dueAt } };
      else properties['Due Date'] = { date: null };
      const relation = await env.DB.prepare(
        'SELECT l.notion_page_id FROM crm_tasks t LEFT JOIN notion_project_links l ON l.organization_id=t.organization_id AND l.portal_project_id=(SELECT j.job_id FROM jobs j WHERE j.order_id=(SELECT o.order_id FROM orders o WHERE o.quote_ref=(SELECT q.quote_ref FROM project_workflows q WHERE q.lead_ref=t.related_lead_ref AND q.organization_id=t.organization_id LIMIT 1) AND o.organization_id=t.organization_id LIMIT 1) LIMIT 1) WHERE t.task_id=? AND t.organization_id=?'
      ).bind(task.taskId,task.organizationId).first<{notion_page_id:string|null}>();
      if (relation?.notion_page_id) properties['Project'] = { relation: [{ id: relation.notion_page_id }] };
      let page: Record<string,unknown>;
      if (row.operation === 'archive') {
        if (existingPageId) await requestNotion(env,'/pages/'+encodeURIComponent(existingPageId),'PATCH',{archived:true});
        page = { id: existingPageId };
      } else if (existingPageId) {
        page = await requestNotion(env,'/pages/'+encodeURIComponent(existingPageId),'PATCH',{properties});
      } else {
        page = await requestNotion(env,'/pages','POST',{parent:{data_source_id:TASK_DATA_SOURCE},properties});
      }
      const pageId = String(page.id || existingPageId);
      const pageUrl = String(page.url || '');
      const timestamp = new Date().toISOString();
      if (row.operation !== 'archive') {
        await env.DB.prepare(`
          INSERT INTO notion_task_links
            (organization_id,portal_task_id,notion_page_id,notion_url,last_synced_at,last_sync_status,last_sync_error,created_at,updated_at)
          VALUES (?,?,?,?,?,'synced',NULL,?,?)
          ON CONFLICT(organization_id,portal_task_id) DO UPDATE SET
            notion_page_id=excluded.notion_page_id,notion_url=excluded.notion_url,
            last_synced_at=excluded.last_synced_at,last_sync_status='synced',last_sync_error=NULL,updated_at=excluded.updated_at
        `).bind(task.organizationId,task.taskId,pageId,pageUrl,timestamp,timestamp,timestamp).run();
      }
      await env.DB.prepare("UPDATE notion_task_sync_outbox SET status='synced',notion_page_id=?,processed_at=?,last_error=NULL WHERE sync_event_id=?")
        .bind(pageId,timestamp,row.sync_event_id).run();
      processed++;
    } catch(error) {
      const attempts = Number(row.attempts || 0) + 1;
      const delayMinutes = Math.min(24*60,Math.pow(2,Math.min(attempts,10)));
      const next = new Date(Date.now()+delayMinutes*60_000).toISOString();
      const message = error instanceof Error ? error.message : 'Notion task sync failed.';
      await env.DB.prepare("UPDATE notion_task_sync_outbox SET status='failed',attempts=?,next_attempt_at=?,last_error=? WHERE sync_event_id=?")
        .bind(attempts,next,message.slice(0,800),row.sync_event_id).run();
      await env.DB.prepare("UPDATE notion_task_links SET last_sync_status='failed',last_sync_error=?,updated_at=? WHERE organization_id=? AND portal_task_id=?")
        .bind(message.slice(0,800),now,row.organization_id,row.portal_task_id).run().catch(()=>({meta:{changes:0}}));
      failed++;
    }
  }
  const remaining = await env.DB.prepare("SELECT COUNT(*) AS count FROM notion_task_sync_outbox WHERE status IN ('pending','failed','processing')").first<{count:number}>();
  return {processed,failed,remaining:Number(remaining?.count||0)};
};

export const importNotionTaskUpdates = async (env: NotionTaskSyncEnv, limit = 50): Promise<{updated:number;ignored:number}> => {
  if (!env.NOTION_API_TOKEN) return {updated:0,ignored:0};
  const cursor = await requestNotion(env,'/data_sources/'+TASK_DATA_SOURCE+'/query','POST',{page_size:Math.max(1,Math.min(100,limit)),sorts:[{timestamp:'last_edited_time',direction:'descending'}]});
  const pages = Array.isArray(cursor.results) ? cursor.results as Array<Record<string,unknown>> : [];
  let updated = 0;
  let ignored = 0;
  for (const page of pages) {
    const props = page.properties as Record<string,Record<string,unknown>>|undefined;
    const portalId = String((props?.['Portal Task ID']?.rich_text as Array<{plain_text?:string}>|undefined)?.[0]?.plain_text||'');
    if (!portalId) { ignored++; continue; }
    const link = await env.DB.prepare('SELECT organization_id,portal_task_id FROM notion_task_links WHERE portal_task_id=?').bind(portalId).first<{organization_id:string;portal_task_id:string}>();
    if (!link) { ignored++; continue; }
    const notionEditedAt = String(page.last_edited_time||'');
    const synced = await env.DB.prepare('SELECT last_synced_at FROM notion_task_links WHERE organization_id=? AND portal_task_id=?').bind(link.organization_id,portalId).first<{last_synced_at:string|null}>();
    if (!notionEditedAt || !synced?.last_synced_at || notionEditedAt <= synced.last_synced_at) { ignored++; continue; }
    const statusRaw = props?.Status?.status as {name?:string}|undefined;
    const status = portalStatus(String(statusRaw?.name||'To do'));
    const dueRaw = props?.['Due Date']?.date as {start?:string}|null|undefined;
    const assigneeRaw = props?.Assignee?.people as Array<{id:string}>|undefined;
    const completion = String((props?.['Completion Evidence']?.url)||'');
    const blocker = String((props?.['Dependencies / Blockers']?.rich_text as Array<{plain_text?:string}>|undefined)?.map(x=>x.plain_text||'').join('')||'');
    const current = await env.DB.prepare('SELECT status,due_at,assigned_to_user_id,updated_at FROM crm_tasks WHERE task_id=? AND organization_id=?')
      .bind(portalId,link.organization_id).first<{status:string;due_at:string|null;assigned_to_user_id:string|null;updated_at:string}>();
    if (!current || new Date(current.updated_at).getTime() > new Date(notionEditedAt).getTime()) { ignored++; continue; }
    const notionAssignee = assigneeRaw?.[0]?.id || null;
    const member = notionAssignee ? await env.DB.prepare("SELECT user_id FROM users WHERE user_id=? AND EXISTS(SELECT 1 FROM tenant_memberships tm WHERE tm.user_id=users.user_id AND tm.tenant_id=? AND tm.status='active')").bind(notionAssignee,link.organization_id).first() : null;
    const assigned = member ? notionAssignee : current.assigned_to_user_id;
    const nowUpdate = new Date().toISOString();
    await env.DB.prepare("UPDATE crm_tasks SET status=?,due_at=?,assigned_to_user_id=?,completed_at=?,updated_at=? WHERE task_id=? AND organization_id=?")
      .bind(status,dueRaw?.start||null,assigned,status==='Completed'?nowUpdate:null,nowUpdate,portalId,link.organization_id).run();
    await env.DB.prepare("UPDATE notion_task_links SET last_synced_at=?,last_sync_status='synced',last_sync_error=NULL,updated_at=? WHERE organization_id=? AND portal_task_id=?")
      .bind(notionEditedAt,nowUpdate,link.organization_id,portalId).run();
    await env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,details,actor_user_id,created_at) VALUES (? ,?,?,'task',?,'NOTION_TASK_UPDATED','Delivery task updated in Notion',?,?,?)")
      .bind('HYN-ACT-'+crypto.randomUUID(),link.organization_id,link.organization_id,portalId,blocker||'Status, due date or assignee synchronised from Notion.', 'notion-sync',nowUpdate).run();
    updated++;
  }
  return {updated,ignored};
};
