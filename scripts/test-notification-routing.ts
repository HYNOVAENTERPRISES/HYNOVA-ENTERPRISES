import assert from 'node:assert/strict';
import { resolveNotificationRecipient } from '../functions/shared/notification-test-routing';

const preview = {
  testMode: 'true',
  pagesBranch: 'codex/approved-procurement-lifecycle',
  testSinkEmail: 'preview-sink@example.invalid'
};

assert.equal(
  resolveNotificationRecipient({ testMode: 'false', pagesBranch: 'main' }, 'customer@example.com', false),
  'customer@example.com',
  'normal delivery keeps the configured recipient when test mode is off'
);
assert.equal(
  resolveNotificationRecipient(preview, 'synthetic@example.invalid', true),
  'preview-sink@example.invalid',
  'synthetic Preview email is redirected to the configured sink'
);
assert.equal(
  resolveNotificationRecipient(preview, 'real-customer@example.com', false),
  null,
  'test mode blocks real lead recipients'
);
assert.equal(
  resolveNotificationRecipient({ ...preview, pagesBranch: 'main' }, 'synthetic@example.invalid', true),
  null,
  'test mode never routes from the production branch'
);
assert.equal(
  resolveNotificationRecipient({ ...preview, pagesBranch: '' }, 'synthetic@example.invalid', true),
  null,
  'test mode fails closed if Pages branch identity is unavailable'
);
assert.equal(
  resolveNotificationRecipient({ ...preview, testSinkEmail: '' }, 'synthetic@example.invalid', true),
  null,
  'test mode fails closed without an explicit sink'
);
assert.equal(
  resolveNotificationRecipient({ ...preview, testSinkEmail: 'not-an-email' }, 'synthetic@example.invalid', true),
  null,
  'test mode fails closed on an invalid sink'
);

console.log('Notification sink routing tests passed; no email provider was contacted.');
