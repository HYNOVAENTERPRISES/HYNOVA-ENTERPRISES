# Technician application security rollout (Preview only)

## Current rollout state

- Branch: `feature/customer-journey-rebuild`
- API and form implementation commits are pushed to the branch and trigger automatic Cloudflare Pages Preview deployments.
- Migration `0001` through `0009` have already been applied manually to the existing Preview D1 database. They must not be replayed.
- Migration `0010_technician_application_security.sql` is additive and has not yet been applied.
- Production must remain untouched.

## Cloudflare operator sequence

1. Confirm the Preview Pages deployment is successful and points to D1 database ID `f4cc47a5-a412-42d6-abb1-feca5f2d8f63`.
2. Confirm the Preview runtime has the existing `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, and `IDENTITY_HASH_KEY` secrets. Do not print or disclose secret values. The site key is public by design and is returned only by the public application-config endpoint.
3. Apply the contents of `migrations/0010_technician_application_security.sql` exactly once to the Preview D1 database. Do not run `0001`-`0009` again. Do not apply `0010` to Production.
4. Verify the three new tables and their indexes exist:
   - `technician_application_rate_limits`
   - `technician_application_amendment_tokens`
   - `technician_application_audit`
5. Confirm the four historical technician applications remain present and unchanged. In particular, retain the canonical reference and the three historical duplicate-review flags; do not delete, merge, or rewrite those records.
6. Report the migration execution result and schema verification. Do not run destructive cleanup or add a unique index on `id_hash` yet.

## Preview functional checks after migration

- Open the latest Preview technician application page and confirm the Turnstile widget loads.
- Confirm Kenyan applicants are prompted for a National ID and non-Kenyan applicants for a passport.
- Submit a controlled test application and verify the raw document number is absent from D1 rows, application JSON, email bodies, logs, and API responses. Only the HMAC fingerprint and limited metadata may be stored.
- Verify duplicate email is rejected and a repeated submission key returns the original application reference without sending duplicate email.
- Verify rate-limit thresholds: 10/IP/hour, 30/IP/day, 3/email/hour, 3/phone/hour, and the configured global daily circuit breaker (default 500).
- Verify a repeated identity fingerprint is flagged for authorized review, not silently deleted.
- Verify authorized operations staff can see flagged historical records and mark an identity review complete; verify an audit row is written.
- Do not treat this checklist as passed until browser and D1 evidence is recorded.

## Important limitations

Applicant amendment request/verification flow and final end-to-end regression checks are still in progress. The system is not production-ready. Keep Paystack in test mode and do not merge PR #9 or deploy Production.


## Technician review email notifications (migration 0011)

Apply `migrations/0011_technician_application_status_notifications.sql` to the Preview D1 database after the matching Pages build is deployed and before testing status transitions. Do not replay migrations 0001–0010. Confirm the new table and index exist before testing. No Production migration is authorized as part of this Preview phase.

Test these transitions with a test technician application and a real controlled recipient inbox:
1. `PENDING REVIEW` → `UNDER VERIFICATION`: applicant receives the verification-in-progress message.
2. `UNDER VERIFICATION` → `APPROVED`: applicant receives approval and onboarding guidance.
3. A separate test application → `REJECTED`: applicant receives the respectful rejection message.
4. Save an unchanged status: no duplicate email is sent.
5. Check `technician_application_status_notifications` for one row per application/status and accurate delivery status.
6. Confirm internal review notes and identity document information are absent from applicant messages.

Also verify that the Security & Audit Console and Phased Roadmap buttons now render their existing views for authorized Admin/Super Admin sessions. Non-admin roles must not gain access to these views.
