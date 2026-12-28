import type { WorkflowSyncDatabase } from './workflowSync';

export interface NotionTaskSyncEnv {
  DB: WorkflowSyncDatabase;
  NOTION_API_TOKEN?: string;
}

interface QueueRow {
  sync_event_id: string;
  organization_id: string;
  portal_task_id: string;
  notion_page_id: string | null;
  operation: 'create' | 'update' | 'archive';
  payload_json: string;
  attempts: number;
}

interface PortalTask {
  taskId: string;
  organizationId: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  startAt: string | null;
  assignedToUserId: string | null;
  relatedCustomerId: string | null;
  relatedLeadRef: string | null;
  relatedContactId: string | null;
  blockers: string | null;
  completionEvidenceUrl: string | null;
  completedAt: string | null;
  updatedAt: string;
  notionPageId?: string | null;
}

const TASK_DATA_SOURCE = '44396fa1-37f7-81ca-a302-000b45dd418f';
const NOTION_VERSION = '2025-09-03';
const PORTAL_URL = 'https://operations.hynovaenterprises.com/';

const requestNotion = async (env: NotionTaskSyncEnv, path: string, method: string, body?: unknown): Promise<Record<string, unknown>> => {
  if (!env.NOTION_API_TOKEN) throw new Error('NOTION_API_TOKEN is not configured for this Cloudflare environment.');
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
  'Open':'To do', 'In Progress':'In progress', 'Waiting':'In review',
  'Completed':'Done', 'Cancelled':'Cancelled'
} as Record<string,string>)[status] || 'To do';

const portalStatus = (status: string): string => ({
  'To do':'Open', 'In progress':'In Progress', 'In review':'Waiting',
  'Blocked':'Waiting', 'Done':'Completed', 'Cancelled':'Cancelled'
} as Record<string,string>)[status] || 'Open';

const richTextValue = (property: Record<string, unknown> | undefined): string => {
  const value = property?.rich_text;
  return Array.isArray(value) ? value.map(item => String((item as Record<string, unknown>).plain_text || '')).join('') : '';
};

export const mappedNotionAssignee = async (env: NotionTaskSyncEnv, organizationId: string, userId: string | null): Promise<string | null> => {
  if (!userId) return null;
  const row = await env.DB.prepare('SELECT notion_user_id FROM portal_notion_user_links WHERE organization_id=? AND user_id=?')
    .bind(organizationId,userId).first<{notion_user_id:string}>();
  return row?.notion_user_id || null;
};

export const mappedPortalAssignee = async (
  env: NotionTaskSyncEnv, organizationId: string, notionUserId: string, currentPortalUserId: string | null
): Promise<string | null> => {
  const row=await env.DB.prepare('SELECT user_id FROM portal_notion_user_links WHERE organization_id=? AND notion_user_id=?')
    .bind(organizationId,notionUserId).first<{user_id:string}>();
  return row?.user_id || currentPortalUserId;
};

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

const toNotionProperties = async (env: NotionTaskSyncEnv, task: PortalTask): Promise<Record<string, unknown>> => {
  const personId = await mappedNotionAssignee(env,task.organizationId,task.assignedToUserId);
  const properties: Record<string,unknown> = {
    'Task': { title: [{ text: { content: task.title.slice(0,180) } }] },
    'Portal Task ID': { rich_text: [{ text: { content: task.taskId } }] },
    'Status': { status: { name: notionStatus(task.status) } },
    'Priority': { select: { name: task.priority } },
    'Portal Record URL': { url: PORTAL_URL },
    'Last Portal Sync': { date: { start: task.updatedAt } },
    'Dependencies / Blockers': { rich_text: task.blockers ? [{text:{content:task.blockers.slice(0,1800)}}] : [] },
    'Completion Evidence': { url: task.completionEvidenceUrl || null },
    'Assignee': { people: personId ? [{id:personId}] : [] },
    'Due Date': { date: task.dueAt ? {start:task.dueAt} : null },
    'Start Date': { date: task.startAt ? {start:task.startAt} : null }
  };
  return properties;
};

export const processNotionTaskSyncQueue = async (env: NotionTaskSyncEnv, limit = 20): Promise<{processed:number;failed:number;remaining:number}> => {
  const now = new Date().toISOString();
  // Release claims left behind by a terminated worker execution.
  const staleBefore = new Date(Date.now()-15*60_000).toISOString();
  await env.DB.prepare(`
    UPDATE notion_task_sync_outbox
    SET status='failed',processing_started_at=NULL,
        next_attempt_at=?,last_error='Recovered stale processing claim.'
    WHERE status='processing' AND (processing_started_at IS NULL OR processing_started_at<=?)
  `).bind(now,staleBefore).run();
  const due = await env.DB.prepare(`
    SELECT sync_event_id,organization_id,portal_task_id,notion_page_id,operation,payload_json,attempts
    FROM notion_task_sync_outbox
    WHERE status IN ('pending','failed') AND next_attempt_at<=?
    ORDER BY created_at LIMIT ?
  `).bind(now,Math.max(1,Math.min(50,limit))).all<QueueRow>();
  let processed = 0;
  let failed = 0;
  for (const row of due.results) {
    const claimed = await env.DB.prepare(`
      UPDATE notion_task_sync_outbox SET status='processing',processing_started_at=?
      WHERE sync_event_id=? AND status IN ('pending','failed') AND next_attempt_at<=?
    `).bind(now,row.sync_event_id,now).run();
    if (!claimed.meta.changes) continue;
    try {
      const task = JSON.parse(row.payload_json) as PortalTask;
      const existingPageId = String(row.notion_page_id || task.notionPageId || '');
      let page: Record<string,unknown>;
      if (row.operation === 'archive') {
        if (existingPageId) await requestNotion(env,'/pages/'+encodeURIComponent(existingPageId),'PATCH',{archived:true});
        page = {id:existingPageId};
      } else if (!env.NOTION_API_TOKEN) {
        throw new Error('NOTION_API_TOKEN is not configured for this Cloudflare environment.');
      } else {
        const properties = await toNotionProperties(env,task);
        if (existingPageId) {
          page = await requestNotion(env,'/pages/'+encodeURIComponent(existingPageId),'PATCH',{properties});
        } else {
          // Recover a previous successful Notion create if the response timed out before
          // its page mapping was committed to D1. Portal Task ID is the idempotency key.
          const recovered = await requestNotion(env,'/data_sources/'+TASK_DATA_SOURCE+'/query','POST',{
            page_size:2,
            filter:{property:'Portal Task ID',rich_text:{equals:task.taskId}}
          });
          const matches = Array.isArray(recovered.results) ? recovered.results as Array<Record<string,unknown>> : [];
          if (matches.length > 1) throw new Error('More than one Notion page matches this portal task ID; manual reconciliation is required.');
          page = matches.length === 1
            ? await requestNotion(env,'/pages/'+encodeURIComponent(String(matches[0].id)),'PATCH',{properties})
            : await requestNotion(env,'/pages','POST',{parent:{data_source_id:TASK_DATA_SOURCE},properties});
        }
      }
      const pageId = String(page.id || existingPageId);
      if (!pageId && row.operation !== 'archive') throw new Error('Notion accepted no page ID for this task sync.');
      const timestamp = new Date().toISOString();
      if (row.operation !== 'archive') {
        await env.DB.prepare(`
          INSERT INTO notion_task_links
            (organization_id,portal_task_id,notion_page_id,notion_url,last_synced_at,last_sync_status,last_sync_error,created_at,updated_at)
          VALUES (?,?,?,?,?,'synced',NULL,?,?)
          ON CONFLICT(organization_id,portal_task_id) DO UPDATE SET
            notion_page_id=excluded.notion_page_id,notion_url=excluded.notion_url,
            last_synced_at=excluded.last_synced_at,last_sync_status='synced',last_sync_error=NULL,updated_at=excluded.updated_at
        `).bind(task.organizationId,task.taskId,pageId,String(page.url||''),timestamp,timestamp,timestamp).run();
      }
      await env.DB.prepare("UPDATE notion_task_sync_outbox SET status='synced',notion_page_id=?,processed_at=?,processing_started_at=NULL,last_error=NULL WHERE sync_event_id=?")
        .bind(pageId,timestamp,row.sync_event_id).run();
      processed++;
    } catch(error) {
      const attempts = Number(row.attempts || 0) + 1;
      const delayMinutes = Math.min(24*60,Math.pow(2,Math.min(attempts,10)));
      const next = new Date(Date.now()+delayMinutes*60_000).toISOString();
      const message = error instanceof Error ? error.message : 'Notion task sync failed.';
      await env.DB.prepare("UPDATE notion_task_sync_outbox SET status='failed',attempts=?,next_attempt_at=?,processing_started_at=NULL,last_error=? WHERE sync_event_id=?")
        .bind(attempts,next,message.slice(0,800),row.sync_event_id).run();
      await env.DB.prepare("UPDATE notion_task_links SET last_sync_status='failed',last_sync_error=?,updated_at=? WHERE organization_id=? AND portal_task_id=?")
        .bind(message.slice(0,800),now,row.organization_id,row.portal_task_id).run();
      failed++;
    }
  }
  const remaining = await env.DB.prepare("SELECT COUNT(*) AS count FROM notion_task_sync_outbox WHERE status IN ('pending','failed','processing')").bind().first<{count:number}>();
  return {processed,failed,remaining:Number(remaining?.count||0)};
};

export const importNotionTaskUpdates = async (env: NotionTaskSyncEnv, limit = 50): Promise<{updated:number;ignored:number}> => {
  if (!env.NOTION_API_TOKEN) return {updated:0,ignored:0};
  const response = await requestNotion(env,'/data_sources/'+TASK_DATA_SOURCE+'/query','POST',{page_size:Math.max(1,Math.min(100,limit)),sorts:[{timestamp:'last_edited_time',direction:'descending'}]});
  const pages = Array.isArray(response.results) ? response.results as Array<Record<string,unknown>> : [];
  let updated = 0;
  let ignored = 0;
  for (const page of pages) {
    const props = page.properties as Record<string,Record<string,unknown>>|undefined;
    const portalId = richTextValue(props?.['Portal Task ID']);
    if (!portalId) { ignored++; continue; }
    const link = await env.DB.prepare('SELECT organization_id,portal_task_id FROM notion_task_links WHERE portal_task_id=? AND notion_page_id=?')
      .bind(portalId,page.id).first<{organization_id:string;portal_task_id:string}>();
    if (!link) { ignored++; continue; }
    const notionEditedAt = String(page.last_edited_time||'');
    const synced = await env.DB.prepare('SELECT last_synced_at FROM notion_task_links WHERE organization_id=? AND portal_task_id=?')
      .bind(link.organization_id,portalId).first<{last_synced_at:string|null}>();
    if (!notionEditedAt || !synced?.last_synced_at || notionEditedAt <= synced.last_synced_at) { ignored++; continue; }

    const current = await env.DB.prepare('SELECT status,due_at,start_at,assigned_to_user_id,created_by,updated_at FROM crm_tasks WHERE task_id=? AND organization_id=?')
      .bind(portalId,link.organization_id)
      .first<{status:string;due_at:string|null;start_at:string|null;assigned_to_user_id:string|null;created_by:string;updated_at:string}>();
    if (!current || new Date(current.updated_at).getTime() > new Date(notionEditedAt).getTime()) { ignored++; continue; }

    const statusRaw = props?.Status?.status as {name?:string}|undefined;
    const status = portalStatus(String(statusRaw?.name||'To do'));
    const dueRaw = props?.['Due Date']?.date as {start?:string}|null|undefined;
    const startRaw = props?.['Start Date']?.date as {start?:string}|null|undefined;
    const assigneePeople = props?.Assignee?.people as Array<{id:string}>|undefined;
    const notionAssigneeId = assigneePeople?.[0]?.id || null;
    let assigned = current.assigned_to_user_id;
    if (notionAssigneeId) {
      assigned = await mappedPortalAssignee(env,link.organization_id,notionAssigneeId,assigned);
    } else if (Array.isArray(assigneePeople) && assigneePeople.length===0) {
      assigned = null;
    }
    const blocker = richTextValue(props?.['Dependencies / Blockers']);
    const evidence = String(props?.['Completion Evidence']?.url||'') || null;
    const nowUpdate = new Date().toISOString();
    const write = await env.DB.prepare(`
      UPDATE crm_tasks
      SET status=?,due_at=?,start_at=?,assigned_to_user_id=?,notion_blockers=?,completion_evidence_url=?,
          completed_at=?,updated_at=?
      WHERE task_id=? AND organization_id=? AND updated_at<=?
    `).bind(status,dueRaw?.start||null,startRaw?.start||null,assigned,blocker||null,evidence,
      status==='Completed'?nowUpdate:null,nowUpdate,portalId,link.organization_id,notionEditedAt).run();
    if (!write.meta.changes) { ignored++; continue; }
    await env.DB.prepare("UPDATE notion_task_links SET last_synced_at=?,last_sync_status='synced',last_sync_error=NULL,updated_at=? WHERE organization_id=? AND portal_task_id=?")
      .bind(notionEditedAt,nowUpdate,link.organization_id,portalId).run();
    await env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,details,actor_user_id,created_at) VALUES (?,?,?,'task',?,'NOTION_TASK_UPDATED','Delivery task updated in Notion',?,?,?)")
      .bind('HYN-ACT-'+crypto.randomUUID(),link.organization_id,link.organization_id,portalId,
        'Status, assignee, schedule, blocker and completion evidence synchronised from Notion.',current.created_by,nowUpdate).run();
    updated++;
  }
  return {updated,ignored};
};

export const linkPortalUserToNotion = async (
  env: NotionTaskSyncEnv,
  organizationId: string,
  userId: string,
  notionUserId: string
): Promise<{userId:string;notionUserId:string;notionUserName:string|null}> => {
  if (!/^[0-9a-f-]{32,36}$/i.test(notionUserId)) throw new Error('A valid Notion user ID is required.');
  const member = await env.DB.prepare(
    "SELECT u.user_id FROM users u JOIN tenant_memberships tm ON tm.user_id=u.user_id WHERE u.user_id=? AND tm.tenant_id=? AND tm.status='active'"
  ).bind(userId,organizationId).first<{user_id:string}>();
  if (!member) throw new Error('The selected portal user is not an active member of this workspace.');
  const notionUser = await requestNotion(env,'/users/'+encodeURIComponent(notionUserId),'GET');
  if (String(notionUser.id||'') !== notionUserId) throw new Error('Notion returned a different user identity.');
  const notionName = typeof notionUser.name === 'string' ? notionUser.name : null;
  const notionUrl = typeof notionUser.url === 'string' ? notionUser.url : null;
  const now = new Date().toISOString();
  await env.DB.prepare(`
    INSERT INTO portal_notion_user_links
      (organization_id,user_id,notion_user_id,notion_user_url,created_at,updated_at)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(organization_id,user_id) DO UPDATE SET
      notion_user_id=excluded.notion_user_id,
      notion_user_url=excluded.notion_user_url,
      updated_at=excluded.updated_at
  `).bind(organizationId,userId,notionUserId,notionUrl,now,now).run();
  return {userId,notionUserId,notionUserName:notionName};
};
