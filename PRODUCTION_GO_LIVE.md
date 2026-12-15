# Production go-live runbook

This runbook prepares the HYNOVA Pages project for production. It does not perform Cloudflare, DNS, or deployment actions.

## Ordered production D1 commands

Run these from the repository root, using an authenticated Wrangler session for the intended Cloudflare account and project.

1. Create the production database:

   ```sh
   npx wrangler d1 create hynova-enterprises-production
   ```

2. Copy the returned database UUID into `env.production.d1_databases[0].database_id` in `wrangler.jsonc`, replacing `REPLACE_WITH_PRODUCTION_D1_ID`. This is a required manual step; do not apply migrations while the placeholder remains.

3. Apply the schema migration to the remote production database:

   ```sh
   npx wrangler d1 execute hynova-enterprises-production --remote --file=migrations/0001_cloudflare_multitenancy.sql
   ```

4. Seed the HYNOVA platform organization only after 0001 succeeds:

   ```sh
   npx wrangler d1 execute hynova-enterprises-production --remote --file=migrations/0002_seed_platform_organization.sql
   ```

   The seed is idempotent and may be run again safely. Afterward, set `PLATFORM_ORGANIZATION_ID` to the inserted stable tenant ID documented in the seed migration. Do not guess or substitute another ID.

## Environment variables and bindings

Set application variables in Cloudflare Pages **Settings → Variables and Secrets**, for both **Preview** and **Production** as appropriate below. Values marked secret must use the secret setting. Use the Wrangler D1 binding for `DB`, not a text variable.

| Name | Secret? | Environments | Code consumption |
| --- | --- | --- | --- |
| `FIREBASE_PROJECT_ID` | No | Preview and Production | `functions/api/[[path]].ts:155,182-183` verifies Firebase ID token audience and issuer |
| `PLATFORM_ADMIN_UIDS` | No (sensitive allowlist) | Preview and Production | `functions/api/[[path]].ts:138` platform-admin authorization |
| `OTP_SECRET_SALT` | Yes | Preview and Production | `functions/api/[[path]].ts:489,495-496,539` OTP hashing and rate-limit buckets |
| `PLATFORM_ORGANIZATION_ID` | No | Preview and Production | `functions/api/[[path]].ts:456-462` resolves active service organization |
| `DB` | No; D1 resource binding | Preview and Production | `functions/api/[[path]].ts:21-22,475`; declared in `wrangler.jsonc` |
| `TWILIO_ACCOUNT_SID` | No; account identifier | Preview and Production if Twilio is selected | `functions/api/[[path]].ts:267-286` |
| `TWILIO_AUTH_TOKEN` | Yes | Preview and Production if Twilio is selected | `functions/api/[[path]].ts:267-286` |
| `TWILIO_VERIFY_SERVICE_SID` | No; service identifier | Preview and Production for Twilio Verify | `functions/api/[[path]].ts:267-271,527,577-581` |
| `TWILIO_PHONE_NUMBER` | No; sender number | Preview and Production for Twilio Programmable SMS | `functions/api/[[path]].ts:282-289` |
| `AT_API_KEY` | Yes | Preview and Production if Africa's Talking is selected | `functions/api/[[path]].ts:296-300` |
| `AT_USERNAME` | No | Preview and Production if Africa's Talking is selected | `functions/api/[[path]].ts:296-300` |
| `GEMINI_API_KEY` | Yes | Preview and Production to enable Gemini AI; optional for core API | `functions/api/[[path]].ts:893,899`; legacy Node path `server.ts:289,292` |
| `GEMINI_MODEL` | No | Preview and Production, optional override | `functions/api/[[path]].ts:899` |
| `VITE_API_BASE_URL` | No | Build time; leave empty for same-origin Pages API | `src/services/apiConfig.ts:8-9` |
| `VITE_GOOGLE_MAPS_API_KEY` | No; public browser key | GitHub Pages build workflow only; not read by the Pages API | `.github/workflows/deploy.yml:27-29` |
| `NODE_ENV` | No | Local/legacy Node runtime and CI only; not a Pages setting | `server.ts:77,738,757`; `src/server/phoneVerification.ts:105`; `scripts/verify-production-deploy.ts:63-65` |
| `HYNOVA_TEST_MODE` | No | Tests only; never enable in production | `src/server/phoneVerification.ts:105`; `scripts/test-multi-tenant-security.ts:10`; `scripts/verify-production-deploy.ts:62-99` |
| `DISABLE_HMR` | No | Local Vite development only | `vite.config.ts:16-20` |

At least one complete SMS provider configuration is required by the runtime preflight: Twilio Verify (account SID, auth token, Verify service SID), Twilio Programmable SMS (account SID, auth token, phone number), or Africa's Talking (API key and username). Choose the provider you actually operate; do not set fake values in Cloudflare.

The Gemini endpoint returns a service-unavailable response when `GEMINI_API_KEY` is absent; the core API can otherwise start without Gemini. The runtime preflight rejects requests with HTTP 503 and the names of missing required settings when any core setting or an SMS provider is missing.

## Firebase and data access controls

`firebase-applet-config.json` is CASE A: it contains only public Firebase web configuration fields. The web API key is a public project identifier, not a server credential. In Google Cloud Console, restrict the key to the production and approved preview HTTP referrers, and restrict its API access to the Identity Toolkit API and only other APIs the client actually uses.

Before enabling production Firebase features, verify Firebase Security Rules deny cross-tenant reads and writes for Firestore and Storage data. Test rules with users from separate tenants; never rely on the public web API key as authorization. The Pages D1 API enforces tenant scoping separately.

## Custom-domain cutover

After the production Pages build is ready and the first production deployment has been deliberately initiated by an authorized operator:

1. In Cloudflare Pages, open project `hynova-enterprises` → **Custom domains**.
2. Add `hynovaenterprises.com` and complete Cloudflare's domain validation for the existing zone.
3. Add `www.hynovaenterprises.com` as a second custom domain and complete validation.
4. Review the exact web records Cloudflare requests for the apex and `www`; confirm the Pages routes and HTTPS certificates are active before directing customer traffic.
5. Verify both hostnames serve the production build and API routes, then monitor authentication and OTP delivery.

No DNS changes are included in this repository work. During the cutover, preserve all mail-related DNS records listed below. Flattening or proxying those records breaks email and OTP delivery.

### DNS records: DO NOT TOUCH

- MX `smtp.google.com`
- The SPF TXT record
- The `google._domainkey` DKIM TXT record
- The `_dmarc` TXT record
- The `send` and `rsend` CNAME records

Do not flatten, proxy, delete, rename, or repoint these records. Flattening these mail records breaks email and OTP delivery.

## Manual Cloudflare checklist remaining

- [ ] Create `hynova-enterprises-production` and replace the production D1 ID placeholder in `wrangler.jsonc`.
- [ ] Apply migrations 0001 then 0002 to production D1; set `PLATFORM_ORGANIZATION_ID` to the stable seeded tenant ID.
- [ ] Set production `FIREBASE_PROJECT_ID`, the real authorized `PLATFORM_ADMIN_UIDS`, `OTP_SECRET_SALT`, and one real SMS-provider configuration as Pages variables/secrets.
- [ ] Set optional production Gemini configuration if AI endpoints should be enabled.
- [ ] Verify the Pages production branch is `main`, production deployments are enabled, and the Pages build uses `npm run build:pages` with output directory `dist`.
- [ ] Review Firebase referrer/API restrictions and test cross-tenant Firebase Security Rules.
- [ ] After approval to release, deploy production and complete the apex/`www` custom-domain cutover without touching protected mail DNS records.

Known gaps left unchanged: M-Pesa is not implemented; Google Sheets synchronization is disabled; the customer portal's mock projects, invoices, and messages are not migrated to live data.
