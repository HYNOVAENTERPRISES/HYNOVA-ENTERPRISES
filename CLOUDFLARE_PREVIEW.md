# Cloudflare preview setup

The Pages Functions and D1 binding use the same Google-only Firebase authentication as production. This setup does not change DNS or production data.

## Preview resources

- Pages build command: `npm run build:pages`
- Pages output directory: `dist`
- D1 binding: `DB`
- Preview database: `hynova-enterprises-preview`
- Schema: `migrations/0001_cloudflare_multitenancy.sql`

Migrations 0001, 0003, 0004, 0005 and 0006 have been confirmed applied to Preview in order. Never apply Preview migrations to Production as part of Preview testing. Authorize each Preview hostname in Firebase Authentication before testing Google sign-in.

## Preview configuration

Required runtime values are `FIREBASE_PROJECT_ID`, `PLATFORM_ADMIN_UIDS`, `PLATFORM_ORGANIZATION_ID`, and the Wrangler D1 binding `DB`. `GEMINI_API_KEY` enables AI features; `GEMINI_MODEL` is optional.

Transactional email uses Resend. Configure these Cloudflare Pages **Preview** variables; keep the API key encrypted and never commit it:
- `RESEND_API_KEY` — Resend API key.
- `BUSINESS_NOTIFICATION_EMAIL` — HYNOVA's internal enquiry-notification recipient.
- `RESEND_FROM_EMAIL` — sender address on the verified `hynovaenterprises.com` domain.

The enquiry handler sends separate business and customer messages. A configured variable set does not prove provider acceptance or inbox delivery; verify both with a real Preview test enquiry and inspect the resulting D1 email notification status and error fields. Resend domain verification and sender authorization must be completed in Resend.

Google sign-in uses a Firebase ID token, verified server-side, and the paired D1 session is checked on each authenticated API request. Do not send Google OAuth access tokens as HYNOVA roles or session credentials.

## Current implementation limits

- Customer and enterprise sign-in use Google/Firebase.
- Google Sheets synchronization and direct Sheets writes are disabled; D1 is the Pages data source.
- M-Pesa payments are not connected.
- Several legacy Express routes and customer portal project, invoice, and messaging workflows have not yet been migrated.
- `otp_verifications` and `otp_rate_limits` are retained legacy tables and are unused. No migration drops them.

## End-to-end Preview transaction

Follow [the Preview E2E runbook](docs/PREVIEW_E2E_RUNBOOK.md) after deploying the latest CI-passing branch commit and applying migrations 0005 then 0006 to the Preview database. Do not declare the workflow complete until a test lead, quote acceptance, technician assignment, completion confirmation and payout calculation are verified in Preview D1.


## Quotation sizing and commercial controls (Preview only)

The additive migration `migrations/0012_quotation_commercial_controls.sql` adds:
- structured BOM, pricing mode, recommended subtotal, direct costs, contribution, deposit/balance and commercial risk fields;
- management exception approval and immutable quotation version history;
- a D1-backed product cost catalogue and catalogue audit ledger.

Before applying, inspect the Preview migration history and pending files. The Preview D1 database configured in `wrangler.jsonc` is `hynova-enterprises-preview` (binding `DB`). Apply only to Preview after confirming the required earlier project workflow migrations are applied. Do not select the Production environment or the `hynova-enterprises-production` database.

The Project Workflow board exposes a management/Finance-only sync action that copies the administrator-maintained browser product-cost catalogue into D1. Costs older than 30 calendar days are stale for approved-catalogue BOM validation. Material BOM lines must match an active D1 SKU; supplier-quote overrides require a quote reference.

Quote issuance is blocked until BOM and commercial assessment pass. Exceptions for contribution below 20%, deposit shortfall, pricing uncertainty, unresolved technical risk or unusual expenditure require a recorded management approval. Incomplete BOMs cannot be overridden. Internal profitability and version history are restricted to OWNER, ADMIN, EXECUTIVE and FINANCE. Technician briefs omit all internal costs.
