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
