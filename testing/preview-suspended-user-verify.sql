-- PREVIEW ONLY verification queries. Run each SELECT separately.
SELECT user_id, firebase_uid, email
FROM users
WHERE firebase_uid = 'VXUsL2Kb1ZZUw1LkXvBggHn4qq33';

SELECT user_id, firebase_uid, email
FROM users
WHERE user_id = 'usr_test_suspended_20261222';

SELECT user_id, firebase_uid, email
FROM users
WHERE email = 'qa.suspended@hynova-qa.test';

SELECT tenant_id, user_id, role, status
FROM tenant_memberships
WHERE user_id = 'usr_test_suspended_20261222';

SELECT
  COUNT(*) AS membership_count,
  SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_memberships,
  SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended_memberships
FROM tenant_memberships;
