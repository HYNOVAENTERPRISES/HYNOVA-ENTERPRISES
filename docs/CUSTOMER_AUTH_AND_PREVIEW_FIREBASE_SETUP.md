# HYNOVA Customer Account Access and Preview Firebase Setup

## Customer account policy

- Customers may self-register through Firebase Google sign-in or Firebase Email/Password.
- Email/Password accounts must verify their email before the HYNOVA API creates a customer membership.
- The API assigns the `CUSTOMER` role and creates the customer's D1 tenant. The browser cannot choose a role or tenant.
- A customer registration does not create a technician, staff, supplier, partner, or administrator membership.
- Technician portal access remains dependent on the approved technician application and administrator activation.
- Administrator access remains invitation/allowlist controlled.

## Firebase project separation is mandatory before Preview testing

Cloudflare previously reported that Preview and Production shared one Firebase project and the same administrator UID allowlist. Do not use the Preview deployment for external testers until Preview has its own Firebase project and administrator identities.

Create a dedicated Firebase project for Preview. In Firebase Authentication:

1. Enable Google sign-in.
2. Enable Email/Password sign-in.
3. Keep email verification required by the HYNOVA API before customer account provisioning.
4. Configure the Preview hostname as an authorized domain. Prefer a stable Preview hostname if the Pages preview subdomain changes.
5. Configure the password-reset and email-verification action URL to return to the Preview hostname.

Keep Production on its existing Firebase project until a separately approved Production configuration change is made.

## Cloudflare Pages build variables

Set the following as Pages **build environment variables** for the Preview environment, using values from the dedicated Preview Firebase project:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`

These Firebase web configuration values are public client configuration, not server secrets. Do not put service-account private keys or other secrets in `VITE_*` variables.

Set the Pages **runtime variables/secrets** for Preview separately:

- `FIREBASE_PROJECT_ID`: exactly the same Preview project ID as `VITE_FIREBASE_PROJECT_ID`.
- `PLATFORM_ADMIN_UIDS`: only the dedicated Preview administrator UID(s); never copy Production administrator UIDs into Preview.
- `PLATFORM_ORGANIZATION_ID`: the organization tenant identifier that exists in the Preview D1 database.

Do not copy Production administrator UIDs into Preview. Do not use Production credentials or Production D1 bindings in Preview.

The Vite build now fails closed for non-`main` Cloudflare Pages branches if any Preview Firebase build variable is missing. This prevents a Preview build from silently falling back to the Firebase project embedded in the local development configuration.

## Production configuration

Production continues to use the existing Firebase web configuration fallback until a separately approved change is made. The runtime `FIREBASE_PROJECT_ID` must match the Firebase project used by the Production frontend. Do not deploy a build with mismatched frontend and API project IDs.

## Preview acceptance checks

Before external Preview testing:

1. Confirm the Pages deployment is marked Preview and is built from the intended feature branch commit.
2. Confirm the six `VITE_FIREBASE_*` values point to the dedicated Preview Firebase project.
3. Confirm the Pages runtime `FIREBASE_PROJECT_ID` matches that Preview project.
4. Confirm the Preview admin allowlist contains only Preview administrator UIDs.
5. Confirm Preview uses its own D1 database binding.
6. Register a new customer with Google and with Email/Password; verify email before account provisioning.
7. Confirm customer registration creates exactly one active `CUSTOMER` membership and one customer tenant in Preview D1.
8. Confirm an unverified email, duplicate phone number, invalid token, and suspended customer membership are rejected.
9. Confirm technician applicants cannot enter the technician portal until approved and activated.
10. Confirm an ordinary customer cannot call staff/admin-only endpoints or read another customer's records.
11. Confirm password reset and email verification links return to the correct environment.

Automated CI source checks are not a substitute for these live Preview checks. Do not merge PR #9 or deploy Production as part of this Preview validation.
