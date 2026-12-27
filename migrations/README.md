# Migration notes

The applied migration 0001 defines the multitenant D1 schema. Legacy `otp_verifications` and `otp_rate_limits` tables remain in place and are unused by Google-only authentication. Keep them; this change does not drop tables or include a destructive migration.


## 0024 — Project and Notion task lifecycle sync

Migration `0024_project_task_lifecycle_sync.sql` is additive and non-destructive.

- `portal_order_project_links` provides one-to-one idempotency between an order and its delivery job.
- `notion_task_links` maps authoritative portal tasks to Notion task pages and records sync health.
- `notion_task_sync_outbox` persists task create/update/archive work for retryable delivery.
- `project_lifecycle_events` records unique, source-keyed lifecycle milestones for handover, completion, warranty and retention automation.

Apply this migration to the production D1 database only as part of the approved complete workflow release after CI, SQL validation and end-to-end acceptance checks pass. Do not apply it independently while the release is incomplete.
