import test from 'node:test';
import assert from 'node:assert/strict';
import { runScheduledSync } from './notion-sync-cron';

test('Scheduled Notion worker pauses without a configured token and leaves the queue untouched',async()=>{
  let touched=false;
  const env={DB:{prepare(){touched=true;throw new Error('D1 should not be touched without credentials.');}}} as any;
  await runScheduledSync(env);
  assert.equal(touched,false);
});
