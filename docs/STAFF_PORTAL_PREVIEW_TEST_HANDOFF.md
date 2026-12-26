# Staff Portal Preview — Cloudflare handoff and test checklist

**Scope:** Preview only. Do not make Production database, Pages, DNS, or Firebase changes as part of this handoff.

## Current verified state

- Pages project: `hynova-enterprises`
- Preview branch: `feature/staff-operations-portal-preview`
- Preview URL: `https://84b42bec.hynova-enterprises.pages.dev`
- Preview D1: `hynova-enterprises-preview`
- Preview D1 ID: `f4cc47a5-a412-42d6-abb1-feca5f2d8f63`
- Preview D1 binding: `DB`
- Build command: `npm run build:pages`
- Build output: `dist`

Migration 0002 (organization_invites role constraint rebuild) was manually applied to Preview on 2026-12-26 and verified in the D1 Console:
- all nine roles inserted successfully, including EXECUTIVE;
- duplicate token_hash was rejected by UNIQUE;
- SUPERUSER was rejected by CHECK;
- all probe rows were deleted;
- invitation table count was 0;
- six existing memberships remained active;
- `idx_org_invites_email(email, expires_at)` exists.

The equivalent source migration is recorded as `migrations/0005_organization_invites_executive_role.sql`. Do not rerun it against Preview; it is for source history and future databases that still have the old constraint. Production is unchanged.

## Cloudflare tasks before user testing

1. Confirm the Pages deployment for `feature/staff-operations-portal-preview` is successful and uses the latest branch commit.
2. Confirm Preview Pages environment has the required runtime values:
   - `FIREBASE_PROJECT_ID`
   - `PLATFORM_ADMIN_UIDS`
   - `PLATFORM_ORGANIZATION_ID`
   - D1 binding `DB` attached to `hynova-enterprises-preview`
3. Confirm Preview build-time Firebase values are configured if the frontend build reads them. Do not copy secrets into GitHub or this file.
4. Confirm Firebase Authentication authorized domains include `84b42bec.hynova-enterprises.pages.dev` and the active branch preview hostname, if using it.
5. Do not configure or attach `operations.hynovaenterprises.com` for this test. The user should test the Pages preview URL.
6. Check `GET /api/health` returns HTTP 200 and `GET /api/auth/me` without credentials returns HTTP 401.
7. Confirm Cloudflare deployment logs show no missing runtime configuration.

## Suspended test identity — preflight and provisioning

Firebase test identity already exists:
- UID: `VXUsL2Kb1ZZUw1LkXvBggHn4qq33`
- Email: `qa.suspended@hynova-qa.test`
- D1 user ID: `usr_test_suspended_20261222`
- Expected tenant: `hynova-platform`
- Expected role/status: `OPERATIONS / suspended`

Run the three preflight SELECT statements in `testing/preview-suspended-user-verify.sql` individually. All must return zero rows. If any returns a row, STOP and inspect; do not insert duplicates.

Then run `testing/preview-suspended-user-provision.sql` in the Preview D1 Console only. Verify the new user and membership, and expected totals of 7 memberships, 6 active, 1 suspended.

Expected application result: the suspended user must not receive an active membership from `getMemberships`, and staff session creation must be denied. Verify through the actual Preview login/API flow; a database row alone does not prove the application denial.

## Test accounts

The six existing active Preview identities are:
- ADMIN — `admin@hynovaenterprises.com`
- EXECUTIVE — `executive@hynovaenterprises.com`
- DISPATCH — `dispatch@hynovaenterprises.com`
- FINANCE — `finance@hynovaenterprises.com`
- OPERATIONS — `operations@hynovaenterprises.com`
- CUSTOMER — `customer@hynovaenterprises.com`

Use the corresponding Firebase test accounts. Do not include passwords, Firebase ID tokens, session tokens, API keys, or other credentials in GitHub.

## User acceptance tests

Run against Preview only:
- public homepage and public enquiry flow remain available;
- health endpoint returns 200;
- unauthenticated `/api/auth/me` returns 401;
- each active staff identity signs in and lands on the correct role experience;
- CUSTOMER cannot access staff-only routes or APIs;
- suspended OPERATIONS identity is denied;
- non-member identity is denied;
- role-specific API requests enforce authorization server-side;
- changing a client-supplied role/header does not grant access;
- expired sessions are rejected;
- logout invalidates the session;
- tenant selection requires an active membership;
- cross-tenant reads/writes are denied;
- ADMIN does not inherit operational permissions unless explicitly granted;
- executive access remains read-only where specified.

Record each result as PASS/FAIL/BLOCKED with request path, method, expected status, actual status, and evidence. Do not count a test as passed based only on code inspection.

## Known implementation caveats to test

- `getSessionAuth` joins only active memberships; verify suspended membership denial through the actual app.
- The source currently exposes both `/api/auth/google/session` and `/api/auth/session`; test both paths and invalid/expired Firebase tokens.
- Invite acceptance and session creation should be exercised under concurrent/replay conditions as part of the security review.
- The code's `EXECUTIVE` role is now permitted by the invitation table constraint, but application authorization still needs role-by-role testing.
- Do not use SQL to fabricate authenticated sessions. Use Firebase sign-in and the real API flow.

## Completion gate

Preview is ready for the user to test only after Cloudflare confirms a successful current deployment, required environment/binding configuration, and the health/auth smoke checks. This handoff does not authorize Production deployment or Production data changes.
