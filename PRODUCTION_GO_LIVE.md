# Production go-live runbook

Production Pages is reported deployed and healthy at commit `53e984a`. Authentication is Google-only through Firebase. For authenticated Pages API requests, the runtime verifies the Firebase ID token and matches its subject to the owner of the hashed, unexpired D1 session.

## Runtime configuration

The Pages preflight requires exactly `DB`, `FIREBASE_PROJECT_ID`, `PLATFORM_ADMIN_UIDS`, and `PLATFORM_ORGANIZATION_ID`. Missing a required value returns HTTP 503 before API dispatch.

| Name | Secret? | Environments | Consumed in code |
| --- | --- | --- | --- |
| `DB` | No; D1 binding | Preview and Production | `functions/api/[[path]].ts` |
| `FIREBASE_PROJECT_ID` | No; project identifier | Preview and Production | `functions/api/[[path]].ts` Firebase issuer/audience verification |
| `PLATFORM_ADMIN_UIDS` | No; sensitive owner-provided allowlist | Production; Preview if admin routes are used | `functions/api/[[path]].ts` platform authorization |
| `PLATFORM_ORGANIZATION_ID` | No; tenant identifier | Preview and Production | `functions/api/[[path]].ts` organization lookup |
| `GEMINI_API_KEY` | Yes | Optional Preview/Production AI | `functions/api/[[path]].ts` AI integration |
| `GEMINI_MODEL` | No | Optional Preview/Production override | `functions/api/[[path]].ts` model selection |
| `VITE_API_BASE_URL` | No | Build-time; usually empty on Pages | `src/services/apiConfig.ts` |
| `VITE_GOOGLE_MAPS_API_KEY` | Public browser key; restrict it | Client build when Maps is enabled | Vite client configuration |
| `APP_URL` | No | Legacy Node only | `.env.example` |
| `DATABASE_URL` | Yes | Legacy Node only | `.env.example` |
| `NODE_ENV` | No | Local/CI and legacy Node | `server.ts` |
| `HYNOVA_TEST_MODE` | No | Tests only | Test scripts |
| `DISABLE_HMR` | No | Local development only | `vite.config.ts` |
| `PRODUCTION_SMOKE_BASE_URL` | No | GitHub Actions smoke | `scripts/smoke-production.ts` |
| `PRODUCTION_SMOKE_FIREBASE_ID_TOKEN` | Yes; short-lived token | Optional authenticated GitHub smoke | `scripts/smoke-production.ts` |
| `PRODUCTION_SMOKE_SESSION_TOKEN` | Yes; short-lived session token | Optional authenticated GitHub smoke | `scripts/smoke-production.ts` |
| `PRODUCTION_SMOKE_EXPECTED_TENANT_ID` | No | GitHub Actions smoke | `scripts/smoke-production.ts` |

`OTP_SECRET_SALT` was used only for OTP-code hashes and OTP rate-limit buckets. Session tokens use an independent SHA-256 hash. The runtime no longer reads the salt. Remove the obsolete `OTP_SECRET_SALT` setting from Cloudflare Pages Production manually after this change is approved. The SMS provider variables are no longer used by authentication or required by runtime preflight.

The Firebase web config, including the Firebase Web API key, is public client configuration. Restrict that key in Google Cloud Console with HTTP-referrer restrictions and Identity Toolkit API restrictions.

Before using Firestore or Firebase Storage data, verify that Firebase Security Rules deny cross-tenant reads and writes. The public API key is not access control; the rules must enforce tenant isolation.

## Ordered production D1 commands

For a new production database, run these exact commands in order. Database `hynova-enterprises-production` was reported already created and migration 0001 already applied, so do not repeat those steps against the existing database.

1. `npx wrangler d1 create hynova-enterprises-production`
2. `npx wrangler d1 migrations apply hynova-enterprises-production --remote --env production` — apply `0001_cloudflare_multitenancy.sql`
3. `npx wrangler d1 execute hynova-enterprises-production --remote --env production --file=migrations/0002_seed_platform_organization.sql`

For a newly created database, set its returned ID in `wrangler.jsonc` before deploying. Migration 0002 is idempotent. Its stable inserted `tenant_id` is the value to set as `PLATFORM_ORGANIZATION_ID`. Do not invent `PLATFORM_ADMIN_UIDS` or an organization ID.

## Google-only smoke verification

The production smoke confirms unauthenticated staff requests return 401. To exercise a tenant-scoped read too, configure short-lived GitHub Actions secrets `PRODUCTION_SMOKE_FIREBASE_ID_TOKEN` and `PRODUCTION_SMOKE_SESSION_TOKEN`, and variable `PRODUCTION_SMOKE_EXPECTED_TENANT_ID`. Both tokens must belong to the same Google identity.

## Custom-domain cutover

1. Confirm production Pages is healthy and the owner has approved cutover.
2. In Cloudflare Pages, add `hynovaenterprises.com` and `www.hynovaenterprises.com` to `hynova-enterprises`.
3. Verify ownership and valid HTTPS certificates.
4. Verify Google sign-in and protected API access on both hostnames before shifting traffic.

This change performs no DNS or custom-domain actions.

### DO NOT TOUCH DNS

Preserve MX `smtp.google.com`, the SPF TXT, `google._domainkey` DKIM TXT, `_dmarc` TXT, and the `send`/`rsend` CNAMEs. Do not flatten, proxy, delete, or rewrite these records. Flattening them breaks email and OTP delivery.

## Retained schema and known gaps

The `otp_verifications` and `otp_rate_limits` D1 tables remain in place and are unused; no destructive migration is included. M-Pesa is not implemented, Sheets sync is unfinished, and customer portal projects, invoices, and messages still use mock data.
