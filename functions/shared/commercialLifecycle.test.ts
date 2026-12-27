import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDepositAmountKes, isDepositVerified, canAdvanceDeliveryStage, canCompleteDeliveryProject, canAcceptQuoteWorkflow, warrantyEndDate } from './commercialLifecycle';

test('Approved mobilisation deposit is exactly 70 percent with whole-KES rounding',()=>{
  assert.equal(calculateDepositAmountKes(100000),70000);
  assert.equal(calculateDepositAmountKes(99999),69999);
  assert.equal(calculateDepositAmountKes(1),1);
  assert.throws(()=>calculateDepositAmountKes(0));
});

test('Only verified payments meeting the full deposit unlock procurement and delivery',()=>{
  assert.equal(isDepositVerified(69999,70000),false);
  assert.equal(isDepositVerified(70000,70000),true);
  assert.equal(canAdvanceDeliveryStage('Awaiting deposit',0,70000),true);
  assert.equal(canAdvanceDeliveryStage('Procurement',69999,70000),false);
  assert.equal(canAdvanceDeliveryStage('Procurement',70000,70000),true);
  assert.equal(canAdvanceDeliveryStage('Installation',0,0),false);
});

test('Completion requires signed handover and warranty periods are bounded',()=>{
  assert.equal(canCompleteDeliveryProject('Handover','Ready'),false);
  assert.equal(canCompleteDeliveryProject('Handover','Signed'),true);
  assert.equal(canCompleteDeliveryProject('Completed','Signed'),true);
  assert.equal(canCompleteDeliveryProject('Completed',null),false);
  assert.equal(warrantyEndDate('2026-01-01T00:00:00.000Z',12),'2027-01-01T00:00:00.000Z');
  assert.throws(()=>warrantyEndDate('2026-01-01T00:00:00.000Z',61));
});

test('Customer acceptance requires a management-approved project workflow',()=>{
  assert.equal(canAcceptQuoteWorkflow('QUOTE_DRAFT',1,null,null),false);
  assert.equal(canAcceptQuoteWorkflow('QUOTE_APPROVED',1,null,null),false);
  assert.equal(canAcceptQuoteWorkflow('QUOTE_APPROVED',1,'2026-12-28T00:00:00.000Z','manager-1'),true);
  assert.equal(canAcceptQuoteWorkflow('IN_PROGRESS',1,'2026-12-28T00:00:00.000Z','manager-1'),true);
  assert.equal(canAcceptQuoteWorkflow('QUOTE_APPROVED',0,null,null),true);
});
