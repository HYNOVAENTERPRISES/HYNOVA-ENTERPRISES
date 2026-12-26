-- PREVIEW ONLY: create the suspended OPERATIONS test identity.
-- Run only after all three preflight SELECT statements return zero rows.
-- Firebase identity must already exist:
-- UID: VXUsL2Kb1ZZUw1LkXvBggHn4qq33
-- Email: qa.suspended@hynova-qa.test
-- User ID: usr_test_suspended_20261222
--
-- Do not run against Production. Do not change the status to active.

INSERT INTO users (user_id, firebase_uid, email, display_name, created_at)
VALUES (
  'usr_test_suspended_20261222',
  'VXUsL2Kb1ZZUw1LkXvBggHn4qq33',
  'qa.suspended@hynova-qa.test',
  'QA Suspended Staff',
  '2026-12-26T00:00:00Z'
);

INSERT INTO tenant_memberships (tenant_id, user_id, role, status, created_at)
VALUES (
  'hynova-platform',
  'usr_test_suspended_20261222',
  'OPERATIONS',
  'suspended',
  '2026-12-26T00:00:00Z'
);

-- Post-checks (run separately):
-- SELECT user_id, firebase_uid, email FROM users
-- WHERE user_id = 'usr_test_suspended_20261222';
-- SELECT tenant_id, user_id, role, status FROM tenant_memberships
-- WHERE user_id = 'usr_test_suspended_20261222';
-- SELECT COUNT(*) AS total_memberships,
--   SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active_memberships,
--   SUM(CASE WHEN status='suspended' THEN 1 ELSE 0 END) AS suspended_memberships
-- FROM tenant_memberships;
