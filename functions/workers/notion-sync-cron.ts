import { importNotionTaskUpdates, processNotionTaskSyncQueue, type NotionTaskSyncEnv } from '../shared/notionTaskSync';

interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface Env extends NotionTaskSyncEnv {
  NOTION_SYNC_BATCH_SIZE?: string;
}

export const runScheduledSync = async (env: Env): Promise<void> => {
  if (!env.NOTION_API_TOKEN) {
    console.warn('HYNOVA Notion sync is paused: NOTION_API_TOKEN is not configured in this preview environment.');
    return;
  }
  const configured = Number(env.NOTION_SYNC_BATCH_SIZE || 20);
  const batchSize = Number.isFinite(configured) ? Math.max(1,Math.min(50,configured)) : 20;
  // Outbound portal changes are applied first; inbound Notion edits then reconcile
  // only already-linked task pages and cannot create authoritative CRM records.
  await processNotionTaskSyncQueue(env,batchSize);
  await importNotionTaskUpdates(env,Math.min(100,batchSize*2));
};

export default {
  scheduled(_controller: ScheduledController, env: Env, context: WorkerExecutionContext): void {
    context.waitUntil(runScheduledSync(env));
  }
};
