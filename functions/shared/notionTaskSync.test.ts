import test from 'node:test';
import assert from 'node:assert/strict';
import { mappedNotionAssignee, mappedPortalAssignee, type NotionTaskSyncEnv } from './notionTaskSync';

const portalUser='portal-user-123';
const notionUser='44396fa1-37f7-81d1-ae1a-000ba833de5e';

const envForMapping=(mapping:{portalUser:string;notionUser:string}|null):NotionTaskSyncEnv=>{
  const DB={
    prepare(sql:string){
      return {
        bind(...params:unknown[]){
          return {
            async first(){
              if(!mapping)return null;
              if(sql.includes('SELECT notion_user_id')&&params[1]===mapping.portalUser)return {notion_user_id:mapping.notionUser};
              if(sql.includes('SELECT user_id')&&params[1]===mapping.notionUser)return {user_id:mapping.portalUser};
              return null;
            }
          };
        }
      };
    }
  };
  return {DB,NOTION_API_TOKEN:'test-token'} as unknown as NotionTaskSyncEnv;
};

test('Portal assignees map outbound to the corresponding Notion people ID',async()=>{
  assert.equal(await mappedNotionAssignee(envForMapping({portalUser,notionUser}),'org-1',portalUser),notionUser);
  assert.equal(await mappedNotionAssignee(envForMapping(null),'org-1',portalUser),null);
});

test('Notion people map inbound to portal users without overwriting an unmapped assignee',async()=>{
  assert.equal(await mappedPortalAssignee(envForMapping({portalUser,notionUser}),'org-1',notionUser,'old-portal-user'),portalUser);
  assert.equal(await mappedPortalAssignee(envForMapping(null),'org-1',notionUser,'existing-assignee'),'existing-assignee');
});
