# Migration notes

The applied migration 0001 defines the multitenant D1 schema. Legacy `otp_verifications` and `otp_rate_limits` tables remain in place and are unused by Google-only authentication. Keep them; this change does not drop tables or include a destructive migration.


Migration 0004 adds public lead enquiries and IP-hash rate limiting. It is additive and does not create a customer login or alter existing payment tables. Apply it to Preview first; Production application is a separate Cloudflare operator action requiring explicit approval. See [PUBLIC_LEAD_NOTIFICATIONS.md](../docs/PUBLIC_LEAD_NOTIFICATIONS.md) for email setup and verification.

Migration 0005 adds the HYNOVA Technician Application registry. It stores application data in D1 and exposes it only through authenticated HYNOVA operations endpoints. It also creates configurable HYNOVA Technician compensation bands and saved project-calculation records, with approval reasons for rate overrides and additional hours. It intentionally does not accept identity-document uploads; configure and security-test private object storage and document authorization before collecting identity files.

Migration 0006 adds the D1 project workflow from enquiry through quote approval, customer acceptance, technician assignment, work completion, customer confirmation and internal payout calculation. It is additive and creates workflow/event tables only; it does not modify payment processing or transfer funds. Apply to Preview only after verifying the Preview database is at migrations 0004 and 0005. Do not apply to Production without a separate explicit approval.

Migration 0006 adds `project_workflows` and `project_workflow_events` for the enquiry → approved quotation → customer acceptance → technician assignment → work → customer confirmation → payout-calculation lifecycle. It is additive and does not change invoices, Paystack, or Production data. Apply only to Preview after confirming migrations 0004 and 0005 are recorded as applied. A successful migration does not itself prove the browser workflow; complete the Preview transaction test before any Production release.

Migration 0007 adds independent delivery status/error fields for technician applicant confirmation emails and HYNOVA business notifications. It preserves the existing aggregate notification fields for compatibility. Apply to Preview only after reviewing the branch deployment; do not apply to Production without separate explicit approval.

Migration 0008 adds a client submission key and unique partial index to `technician_applications`. Repeated POSTs carrying the same key return the original application reference instead of creating a second application or resending emails. Apply to Preview only before deploying the matching application code; do not apply to Production without separate explicit approval.


Migration 0011 adds `technician_application_status_notifications`, an append-once-per-application/status delivery ledger for applicant emails when an application moves to UNDER VERIFICATION, APPROVED or REJECTED. It stores provider acceptance/failure state and supports safe retry after failed or unconfigured attempts without resending already accepted messages. Apply to Preview only after deploying the matching API code; verify the table and index before testing. Do not apply to Production without separate explicit approval.


Migration 0012_quotation_commercial_controls adds quote BOM, pricing mode/recommended subtotal, direct-cost, contribution, deposit-coverage, commercial risk flags and management-approval fields, plus the D1-backed product cost catalogue and its audit ledger to `project_workflows`. It is additive. Quote issue is blocked until BOM completeness and commercial assessment are recorded; exceptions require a named management approver and reason. Internal profitability reads are restricted to OWNER, ADMIN, EXECUTIVE and FINANCE. Apply to Preview only after 0006 and verify the new columns/index before testing. This migration shares the 0012 numeric prefix with the separate website-enquiry notification migration on the stacked PR #10 branch; the full migration filenames are distinct. Do not apply to Production without separate explicit approval.
Migration 0014 aligns any already-initialized Preview technician compensation settings with the approved HYNOVA hourly bands (Associate KES 450, Professional KES 650, Specialist KES 850). It intentionally leaves the separate technician-network platform fee and minimum platform fee unchanged. Apply to Preview only after confirming migrations 0005 and the quotation workflow prerequisites are recorded; Production remains a separate explicit approval.


Migration 0015_quotation_relational_foundation adds normalized supplier records and supplier-specific cost history, version-scoped quotation BOM lines with immutable cost snapshots, structured internal cost summaries (including upfront expenditure and deposit coverage), version-specific approval decision records, and a separate package catalogue with package components. It creates a separate `hynova_product_catalogue` for product identity and published customer prices, keeping it distinct from the legacy cost catalogue in migration 0012, and reuses the `project_quote_versions` table from migration 0012. It does not alter legacy `quotes` rows. Supplier acquisition costs are not seeded from customer-facing published prices. Apply to Preview only after verifying 0006 and 0012 are applied and the referenced organizations/users tables exist. Production remains untouched unless separately authorised.


Migration 0016 adds the Preview-first procurement and material accountability data foundation: procurement requests with independent technical, commercial and funding approval records; supplier purchase orders and line items; goods receipts with accepted/rejected quantity and specification checks; dispatch records; technician material requests; append-only material movements; supplier obligations; and project cost reconciliation. It is additive and depends on migrations 0012 and 0015. A verified customer deposit is evidence for funding review only and does not automatically authorise a purchase order. Apply to Preview only after confirming 0015 is present and the migration's parent composite keys/indexes are valid. The migration does not deploy or enable API workflows; matching authenticated API handlers and role tests remain a required next slice. Production remains untouched unless separately authorised.


Migration 0017 canonicalizes product identity without converting the legacy cost catalogue into verified data. It copies only SKU, name, category, unit and active state from `hynova_product_cost_catalog` into `hynova_product_catalogue`; published selling-price fields remain NULL and no supplier, acquisition cost, availability or warranty claim is imported. The legacy table and audit rows are retained unchanged for traceability. New quote BOM checks use canonical product identity and supplier-specific records in `hynova_supplier_product_cost_history`. Rollback is additive: stop using the canonical rows introduced by the migration and preserve both tables; do not delete quote snapshots, versions or audit events. Apply to Preview only after verifying the migration ledger and taking a D1 export. Production remains untouched.


Migration 0018 separates supplier discovery from management approval. A discovered candidate remains only in `hynova_supplier_candidates`; the approval route is restricted to OWNER/ADMIN/EXECUTIVE and only then creates an active supplier record. Supplier cost observations require an active approved supplier, an active canonical SKU, an evidence reference and an authorized management/Finance actor. Supplier quotes remain `SUPPLIER_QUOTE`; invoice verified acquisition costs remain `SUPPLIER_INVOICE`. Neither is populated from published retail data.

Migration 0019 seeds 38 HYNOVA-published product identities/prices from `HYNOVA OPS.xlsx` (`Product_Catalog`) and 67 HYNOVA package prices from `HYNOVA Security and Power Packages.pdf` (December 2026). The amounts are customer-facing published prices only; no supplier relationship, acquisition cost, stock, availability or warranty is imported. Package prices that need site measurement are marked `SURVEY_REQUIRED`; other package prices are `INDICATIVE`, except the one-off Google Business Profile package. Source discrepancy: the workbook lists Google Business Profile setup at KSh 20,000 ex VAT while the PDF lists KSh 15,000 one-off. Both source-labelled entries are preserved; management must choose which to quote. The migration is idempotent and only fills empty published price fields for existing catalogue SKUs.

Migrations 0018 and 0019 are Preview-only for this implementation. Before applying, confirm Preview contains migrations 0015–0017. Do not apply these to Production without a separate approval. To roll back, stop using the new supplier candidates and package/catalogue seed rows; retain the audit events, supplier observations, quote snapshots and procurement records.


Migration 0020 records lead site surveys and adds a selected package code to each project workflow. Survey-dependent package quotations are blocked unless the lead has a completed, evidence-backed site survey. The quote API rejects a separate customer labour charge when the selected package already includes installation. Fixed-published package pricing cannot receive an additional cost-plus markup. The Google Business Profile package is blocked until management resolves the workbook/PDF KSh 20,000 versus KSh 15,000 published-price conflict. Survey records and status events are retained; no existing quote or enquiry is rewritten. Apply 0020 only after 0018 and 0019 on Preview. Production remains untouched.

## Preview migration-ledger reconciliation

Preview D1 currently has the schema and research seed from migration 0021, but has no `d1_migrations` table. Migration 0021 was applied through the D1 SQL endpoint and is not recorded in Wrangler's ledger. This is a bookkeeping gap; the verified schema is not evidence that earlier migrations are all represented in the ledger.

**Do not run `wrangler d1 migrations apply` against this Preview database yet.** With no ledger, the command creates the bookkeeping table and treats every migration file as unapplied, applying them in numeric order. Some historical migrations may collide with existing objects or repeat data changes.

Safe recovery procedure:

1. Export/backup Preview D1 and pause automated remote migration application.
2. Enumerate the exact migration filenames from the branch used for the deployment. For each migration, compare its complete DDL/DML effects with the Preview schema and data, and record evidence for whether it was applied. Do not infer application from a later table existing when an earlier data change or seed might be absent.
3. Review duplicate numeric prefixes and ordering (including the two distinct 0012 files) against the deployed branch's actual migration set.
4. Only after every historical file is accounted for, create/adopt the official Wrangler `d1_migrations` bookkeeping schema and record the exact relative filenames proven applied. Do not mark an unverified migration as applied.
5. Read the ledger back, run `wrangler d1 migrations list` in Preview mode, and confirm only genuinely new migrations remain. Then apply one reviewed Preview migration at a time and verify its schema/data effects.
6. Keep Production completely separate; do not use this Preview reconciliation as authorization to migrate Production.

Cloudflare documents that `d1_migrations` is Wrangler's bookkeeping table and `migrations apply` diffs files against it, applying unrecorded files in numeric order: [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) and [D1 CLI commands](https://developers.cloudflare.com/d1/cli-commands/).

Current check: the 9 migration-0021 tables and 4 indexes are present in Preview; no `d1_migrations` table exists. No migration or ledger write was run during this check. Full per-file historical reconciliation remains outstanding.
