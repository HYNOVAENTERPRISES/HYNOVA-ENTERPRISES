# Migration notes

The applied migration 0001 defines the multitenant D1 schema. Legacy `otp_verifications` and `otp_rate_limits` tables remain in place and are unused by Google-only authentication. Keep them; this change does not drop tables or include a destructive migration.


## 0024 — Project and Notion task lifecycle sync

Migration `0024_project_task_lifecycle_sync.sql` is additive and non-destructive.

- `portal_order_project_links` provides one-to-one idempotency between an order and its delivery job.
- `notion_task_links` maps authoritative portal tasks to Notion task pages and records sync health.
- `notion_task_sync_outbox` persists task create/update/archive work for retryable delivery.
- `project_lifecycle_events` records unique, source-keyed lifecycle milestones for handover, completion, warranty and retention automation.

Apply this migration to the production D1 database only as part of the approved complete workflow release after CI, SQL validation and end-to-end acceptance checks pass. Do not apply it independently while the release is incomplete.


## 0025 — Notion task schedule, evidence and identity mapping

Migration `0025_notion_task_fields_and_identity_links.sql` is additive.

- Adds task start date, blocker notes and completion evidence URL to the authoritative CRM task row.
- Adds an organization-scoped mapping between a portal staff user and their Notion user identity. Unmapped people are not assigned by guessing IDs.
- Notion-originated task updates are accepted only for pages already linked to an existing portal task. Customer, quote, payment and procurement authority remains in the portal.
- Apply `0024` and `0025` together only during the complete approved release after clean-database migration tests and CI pass. Do not apply either migration independently to production.



## 0026 — Commercial-to-delivery lifecycle

Migration `0026_commercial_delivery_lifecycle.sql` adds the order deposit gate, unique quote-to-order and order-to-job activation constraints, structured handover sign-offs, warranty records and scheduled maintenance records.

- A customer accepting an issued quotation creates one order and one delivery job. Repeated requests return the existing records.
- The order remains deposit-pending. Procurement and all later delivery stages require verified successful payments meeting the approved 70% mobilisation deposit.
- Payment verification advances the job to Procurement and records unique deposit/procurement lifecycle events. A payment initiation or customer screenshot is not proof of payment.
- Handover, sign-off, project completion, warranty commencement and maintenance schedules are recorded against the authoritative job and organization.
- Apply migration 0026 only after 0024 and 0025, and only in preview during acceptance testing. Do not apply to production until the complete release is approved.

## Preview-only scheduled Notion task worker

The scheduled worker is defined in `functions/workers/notion-sync-cron.ts` and configured by `wrangler.notion-sync.preview.jsonc`. It runs every five minutes against the **preview D1 database only**.

Before deploying the worker to the preview environment:

1. Confirm the Notion integration has access to the HYNOVA Delivery Tasks data source and that the configured data source property names match the integration schema.
2. Set the preview worker secret: `npx wrangler secret put NOTION_API_TOKEN --config wrangler.notion-sync.preview.jsonc`.
3. Deploy only the preview worker with `npm run deploy:notion-sync:preview`.
4. Verify the worker's scheduled execution logs and the protected portal queue-health endpoint. Do not use the production D1 ID or production Worker configuration for this validation.

The worker processes outbound portal task changes first, then imports edits only for pages already linked to portal task IDs. Portal D1 remains authoritative. Stale claims older than 15 minutes are released for retry. The worker is not deployed automatically by this PR and no production resource is changed by these commits.


## 0027 — Project workflow foundation reconciliation

Migration `0027_project_workflow_foundation_reconciliation.sql` makes the legacy `project_workflows` and `project_workflow_events` base schema explicit in the tracked migration chain. Some long-lived HYNOVA databases received these tables before their creation SQL was retained in the repository. The migration uses `CREATE TABLE IF NOT EXISTS` and therefore preserves existing workflow records. Apply it after 0026 in preview and include it in the complete release migration set.


## Production scheduled Notion task worker

The production D1 database has migrations 0024–0027 applied. The production Worker configuration is `wrangler.notion-sync.production.jsonc` and targets only `hynova-enterprises-production`.

The production Pages application already has a `NOTION_API_TOKEN` setting, but Cloudflare Pages environment secrets are not automatically shared with a separately deployed Worker. Before deploying the Worker, configure a Worker secret with the same Notion integration token using the Cloudflare Workers dashboard (Worker: `hynova-notion-sync`, Settings → Variables and Secrets → Add secret → `NOTION_API_TOKEN`). Do not place the token in source control, a config file, or chat. After the secret is saved, deploy with `npm run deploy:notion-sync:production`.

The Worker runs every five minutes, processes outbound task changes before importing linked Notion task updates, and uses the production D1 database. Validate the first scheduled run, queue health, Notion task creation/update and inbound status reconciliation before considering item 6 complete.
