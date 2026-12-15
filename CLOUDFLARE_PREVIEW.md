# Cloudflare preview setup

The Cloudflare Pages Functions and D1 integration in this branch is a preview implementation. It does not change DNS, production bindings, or production data.

## Preview resources

- Pages build command: `npm run build:pages`
- Pages output directory: `dist`
- D1 binding name: `DB`
- Preview database: `hynova-enterprises-preview`
- Migration: `migrations/0001_cloudflare_multitenancy.sql`

Apply the migration only to the preview database after reviewing the schema. Do not import the old SQLite database or customer rows.
Authorize the stable Pages branch-preview hostname in Firebase Authentication before testing staff sign-in.

## Preview environment variables

Set these in Cloudflare Pages under **Preview** only:

- `FIREBASE_PROJECT_ID`
- `OTP_SECRET_SALT` — a long, random value used to hash OTPs
- `PLATFORM_ADMIN_UIDS` — comma-separated Firebase UIDs authorized to create organizations
- `PLATFORM_ORGANIZATION_ID` — the active HYNOVA service-organization tenant ID used to associate customer-created records with operations
- SMS provider credentials: Twilio Verify (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`), Twilio SMS (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`), or Africa's Talking (`AT_API_KEY`, `AT_USERNAME`)
- `GEMINI_API_KEY` for the AI assistant; `GEMINI_MODEL` is optional

The OTP endpoint enforces cooldowns plus per-IP and per-phone request limits. These limits are a baseline; enable Cloudflare Turnstile or an equivalent abuse control before public production use.

Never put these values in `VITE_*` variables or commit them to the repository. The Firebase ID token verifies staff identity; Google OAuth access tokens must not be used as HYNOVA roles.

## Current implementation limits

- Customer phone OTP, verified Firebase staff sessions, organization membership, invitations, organization-scoped D1 records, quotes, support tickets, and basic technician/job writes are implemented in Pages Functions.
- Google Sheets synchronization and direct Sheets writes are disabled; D1 is the preview data source.
- M-Pesa payments are not connected. The preview must not report a survey as booked or paid.
- Several legacy Express routes and the customer portal's full project, invoice, and messaging workflows have not yet been migrated.
- Required Preview variables and the SQL migration must be configured/applied before API features can be exercised. The migration contains schema only.
