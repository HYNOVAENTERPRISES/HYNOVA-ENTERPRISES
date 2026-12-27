import test from 'node:test';
import assert from 'node:assert/strict';
import { externalTemplateFor, type WorkflowStageEvent } from './workflowSync';

const event=(entityType:WorkflowStageEvent['entityType'],newStage:string):WorkflowStageEvent=>({
  eventId:'test-event',tenantId:'tenant',organizationId:'tenant',entityType,entityId:'HYN-TEST',
  previousStage:'Previous',newStage,actorUserId:'user',portalUrl:'https://hynovaenterprises.com/',
  title:'HYNOVA project',createdAt:'2026-12-28T10:00:00.000Z',
  externalRecipientEmail:'customer@example.com',externalRecipientName:'Customer',externalAudience:'customer'
});

test('Customer delivery emails are allowlisted to approved lifecycle stages',()=>{
  for(const stage of ['Procurement','Ready for dispatch','Scheduling','Installation','Testing','Handover','Completed']){
    const template=externalTemplateFor(event('job',stage));
    assert.ok(template,stage+' should have an approved customer template');
    assert.ok(template.subject.startsWith('HYNOVA')||template.subject.startsWith('Your HYNOVA'));
  }
  assert.equal(externalTemplateFor(event('job','On hold')),null);
  assert.ok(externalTemplateFor(event('sales_lead','Quote issued')));
  assert.ok(externalTemplateFor(event('quote','Quote issued')));
  assert.equal(externalTemplateFor(event('quote','Accepted')),null);
});

test('Applicant messages use controlled application status templates',()=>{
  assert.ok(externalTemplateFor(event('technician_application','Received')));
  assert.ok(externalTemplateFor(event('technician_application','Vetted')));
  assert.equal(externalTemplateFor(event('technician_application','Random status')),null);
});
