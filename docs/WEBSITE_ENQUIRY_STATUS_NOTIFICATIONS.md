# Website enquiry status email notifications

The authenticated Operations API sends one customer-facing email after each successful change to an enquiry's existing `follow_up_status`. The eight supported values remain exactly as defined by migration 0004: `New`, `Contacted`, `Survey Requested`, `Survey Booked`, `Survey Completed`, `Quote Prepared`, `Converted` and `Closed`.

The status email is a secondary action: the enquiry status is committed first, and an email failure is recorded without reverting or corrupting the enquiry. Each transition has its own notification event ID. The originating request's idempotency key is unique when supplied, while legitimate later transitions back to an earlier status remain valid. Resend receives a stable provider idempotency key derived from the notification event ID.

The Operations enquiry inbox exposes transition history, previous/current status, delivery state, attempt count, last error and the staff actor. Failed or unconfigured status messages can be retried individually. A retry never changes the enquiry status and does not create a second transition event.

## Preview configuration

Use the existing server-side Cloudflare Pages Preview configuration:
- `RESEND_API_KEY` — encrypted Resend API key.
- `RESEND_FROM_EMAIL` — sender on a verified HYNOVA domain.

No email credentials are exposed to browser variables. The status email goes only to the customer's enquiry email; the existing initial business/customer submission emails are unchanged. WhatsApp is not used by this feature.

## Preview rollout

1. Confirm Preview already has migrations 0004 and 0012.
2. Apply migration 0013 to Preview to add the nullable actor reference.
3. Deploy this feature branch to the existing Cloudflare Pages Preview project.
4. Confirm the Preview Resend key and verified sender are configured.
5. Use a controlled test enquiry, never a genuine customer record.
6. Exercise all eight status values, including a repeat transition and a replayed idempotency key.
7. Inspect `website_enquiry_status_notifications` and verify provider acceptance plus the actual recipient mailbox.
8. Confirm technician approval/rejection notifications still work.

Resend's accepted response means provider acceptance, not guaranteed inbox delivery. Check Resend events and the destination mailbox. Do not change Production secrets, migrate Production D1, merge PR #9, or deploy Production as part of this work.
