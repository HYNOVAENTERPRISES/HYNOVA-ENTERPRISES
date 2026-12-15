# Production go-live status and runbook

Status in this document reflects the operator-provided verified Cloudflare state supplied for this task. No Cloudflare API was used to recheck it.

## Completed

- **Production D1 created:** `hynova-enterprises-production`, ID `a31791dd-cdb8-4ad4-9761-61ae53b64792`.
- **Migration 0001 applied:** already applied to production and preview. Both databases have 13 tables and 15 indexes.
- **Platform organization seeded:** `hynova-platform` exists in both databases with type `organization`, name `HYNOVA Enterprises`, and status `active`.
- **Production Pages variables/binding configured:** `DB`, `FIREBASE_PROJECT_ID`, `PLATFORM_ORGANIZATION_ID=hynova-platform`, and `OTP_SECRET_SALT` are reported set.
- `wrangler.jsonc` points the production D1 binding at the existing production database ID and preserves the preview D1 binding.

## Pending

- **`PLATFORM_ADMIN_UIDS`:** owner must supply the Firebase UID(s). Set as a Pages variable in each environment where API routes will be used. Never commit real UID values to Git.
- **Merge PR #1 to `main`: DONE.** Merge commit `43a40fa1e6d16de70aaaa508d2426c9444e00a46`.
- **GitHub Pages deployment:** DONE at merge commit `43a40fa1e6d16de70aaaa508d2426c9444e00a46`; Vite build and deploy succeeded in [GitHub Actions run 49606246593](https://github.com/HYNOVAENTERPRISES/HYNOVA-ENTERPRISES/actions/runs/49606246593). The repository CNAME identifies `https://hynovaenterprises.com` as its GitHub Pages URL.
- **Cloudflare Pages production deployment:** status and URL are not available from the authorized GitHub records; verify in the Cloudflare dashboard before domain cutover. Do not infer a Cloudflare deployment from the GitHub Pages run.
- **SMS provider configuration:** status was not included in the verified environment state. Set one complete real provider configuration before enabling OTP delivery.
- **Custom domains:** pending; do not add them until the launch owner approves the DNS cutover documented in `DNS_CUTOVER.md`.
- **Smoke test credentials:** configure GitHub Actions secret `PRODUCTION_SMOKE_SESSION_TOKEN` and variable `PRODUCTION_SMOKE_EXPECTED_TENANT_ID` for a tenant test account before deployment.

## Do not rerun the applied database setup

**Do not execute migration 0001 on either database.** It is already applied and is not safe to reapply because its tables already exist.

The HYNOVA organization row is already present in both databases as `hynova-platform`. Migration 0002 is an idempotent insert documenting that stable value, but it has already been seeded operationally; there is no need to execute it for this cutover. Its `INSERT OR IGNORE` is a verified no-op against the supplied database state because the primary key already exists.

## Required runtime settings

The Pages Function preflight at `functions/api/[[path]].ts:1259-1266` checks these required settings before dispatching any API route:

| Name | Secret? | Production status | Preview status | Code consumption |
| --- | --- | --- | --- | --- |
| `DB` | D1 binding, not a secret | **DONE** | Binding declared in Wrangler; operator state says preview exists | `functions/api/[[path]].ts:21-22,475` |
| `FIREBASE_PROJECT_ID` | No | **DONE** | **DONE** | `functions/api/[[path]].ts:155,182-183` |
| `PLATFORM_ADMIN_UIDS` | No; sensitive owner-provided allowlist | **PENDING** | Confirm/set for Preview if using API there | `functions/api/[[path]].ts:162,667,737` |
| `OTP_SECRET_SALT` | Yes | **DONE** | **DONE** | `functions/api/[[path]].ts:489,495-496,539` |
| `PLATFORM_ORGANIZATION_ID` | No | **DONE: hynova-platform** | Set to `hynova-platform` if not already present | `functions/api/[[path]].ts:456-462` |
| One SMS provider group | Provider tokens/API keys are secrets | **PENDING verification/configuration** | **PENDING verification/configuration** | `functions/api/[[path]].ts:267-300,527,577-581` |

The preflight also requires a complete SMS provider group: Twilio Verify (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`), Twilio Programmable SMS (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`), or Africa's Talking (`AT_API_KEY`, `AT_USERNAME`). Do not use example values in Pages settings.

If `PLATFORM_ADMIN_UIDS` is absent or empty, the preflight responds with HTTP 503 **before routing every Pages Function request**. This blocks all API paths, including Google staff sign-in at `POST /api/auth/google/session`, tenant-scoped customer reads at `GET /api/customer/quotes`, staff operational reads at `GET /api/sheets/worksheets`, and organization creation at `POST /api/admin/organizations`. Static page assets can still load, but API-backed login and features cannot work. Once configured, unauthenticated requests to the staff route must still return HTTP 401.

Other environment variables read by code:

| Name | Secret? | Environment | Code consumption |
| --- | --- | --- | --- |
| `TWILIO_ACCOUNT_SID` | No; identifier | Preview/Production if using Twilio | `functions/api/[[path]].ts:267-286`; legacy Node `src/server/phoneVerification.ts:89,180` |
| `TWILIO_AUTH_TOKEN` | Yes | Preview/Production if using Twilio | `functions/api/[[path]].ts:267-286`; legacy Node `src/server/phoneVerification.ts:89,181` |
| `TWILIO_VERIFY_SERVICE_SID` | No; identifier | Preview/Production for Verify | `functions/api/[[path]].ts:267-271,527,577-581` |
| `TWILIO_PHONE_NUMBER` | No | Preview/Production for Twilio SMS | `functions/api/[[path]].ts:282-289` |
| `AT_API_KEY` | Yes | Preview/Production if using Africa's Talking | `functions/api/[[path]].ts:296-300` |
| `AT_USERNAME` | No | Preview/Production if using Africa's Talking | `functions/api/[[path]].ts:296-300` |
| `GEMINI_API_KEY` | Yes | Optional Preview/Production AI feature | `functions/api/[[path]].ts:893,899`; legacy `server.ts:289,292` |
| `GEMINI_MODEL` | No | Optional Preview/Production override | `functions/api/[[path]].ts:899` |
| `VITE_API_BASE_URL` | No | Build-time; empty for same-origin Pages | `src/services/apiConfig.ts:8-9` |
| `VITE_GOOGLE_MAPS_API_KEY` | Public browser-key name; do not put an unrestricted value in builds | Existing GitHub Pages workflow only | `.github/workflows/deploy.yml:27-29`; no direct Pages API read |
| `NODE_ENV` | No | Local/legacy Node and CI only | `server.ts:77,738,757`; `src/server/phoneVerification.ts:105`; `scripts/verify-production-deploy.ts:63-65` |
| `HYNOVA_TEST_MODE` | No | Tests only; never Production | `src/server/phoneVerification.ts:105`; `scripts/test-multi-tenant-security.ts:10`; `scripts/verify-production-deploy.ts:62-99` |
| `DISABLE_HMR` | No | Local Vite development only | `vite.config.ts:16-20` |
| `PRODUCTION_SMOKE_BASE_URL` | No | GitHub Actions smoke workflow | `scripts/smoke-production.ts:2-6` |
| `PRODUCTION_SMOKE_SESSION_TOKEN` | Yes; short-lived session credential | GitHub Actions secret for smoke workflow | `scripts/smoke-production.ts:2-6` |
| `PRODUCTION_SMOKE_EXPECTED_TENANT_ID` | No | GitHub Actions variable for smoke workflow | `scripts/smoke-production.ts:2-6` |

The public Firebase web configuration in `firebase-applet-config.json` is CASE A and contains no service-account material. In Google Cloud Console, restrict its API key to approved HTTP referrers and the Identity Toolkit API (plus only APIs the client actually needs). Verify Firebase Security Rules deny cross-tenant Firestore/Storage reads and writes; a public web key does not authorize data access.

## Post-deploy smoke test

The production smoke workflow listens for a successful GitHub `production` deployment status. The GitHub Pages deployment used environment `github-pages`, so its status event did not run this smoke check. If the Cloudflare integration does not emit a `production` deployment status, run the workflow manually with the deployed Pages URL. Configure the GitHub Actions secret `PRODUCTION_SMOKE_SESSION_TOKEN` with a short-lived session for a test account and the Actions variable `PRODUCTION_SMOKE_EXPECTED_TENANT_ID` with that account's tenant ID. The script checks a tenant-scoped quotes read and requires an unauthenticated staff worksheets request to return 401. It fails on missing settings, wrong tenant context, or unexpected HTTP status. Never print or commit the session token.

## Production release and domain cutover

PR #1 has been merged to `main`. The GitHub Pages build/deploy succeeded, but that does not confirm Cloudflare Pages status. Confirm the Cloudflare Pages production deployment separately before asking the domain owner to perform the cutover. Do not make DNS changes from this repository task. Follow `DNS_CUTOVER.md` only after explicit cutover approval, and preserve every mail record listed there.

Known blockers for public launch are listed in `KNOWN_GAPS.md`.
