-- PREVIEW ONLY rollback for the suspended OPERATIONS QA identity.
-- Run only when the suspended-user test is finished and no QA evidence needs it.
-- Order matters because sessions and memberships reference users.

DELETE FROM sessions
WHERE user_id = 'usr_test_suspended_20261222';

DELETE FROM tenant_memberships
WHERE user_id = 'usr_test_suspended_20261222'
  AND tenant_id = 'hynova-platform';

DELETE FROM users
WHERE user_id = 'usr_test_suspended_20261222'
  AND firebase_uid = 'VXUsL2Kb1ZZUw1LkXvBggHn4qq33'
  AND email = 'qa.suspended@hynova-qa.test';

-- Verify all three are absent after cleanup:
-- SELECT COUNT(*) FROM sessions WHERE user_id='usr_test_suspended_20261222';
-- SELECT COUNT(*) FROM tenant_memberships WHERE user_id='usr_test_suspended_20261222';
-- SELECT COUNT(*) FROM users WHERE user_id='usr_test_suspended_20261222';
