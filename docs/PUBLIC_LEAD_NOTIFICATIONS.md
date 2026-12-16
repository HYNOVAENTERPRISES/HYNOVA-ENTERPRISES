# Public enquiry email notifications

The public discovery flow writes the enquiry to Cloudflare D1 first. Email is a secondary notification; a mail-provider outage does not discard the enquiry.

The Cloudflare Pages Function supports Resend. Every new public enquiry now requires a valid customer email address. On submission, the function sends one message to the HYNOVA business inbox and a separate acknowledgement/copy to the customer. Each delivery is tracked independently; partial or failed sends do not discard the D1 enquiry. Email delivery is **not configured or verified by this code change**. Until all three values are configured and a real delivery test succeeds, new enquiries will be stored with notification status `pending_configuration`.

Configure these as encrypted Cloudflare Pages secrets/variables for the appropriate environment (never commit values or place them in browser variables):

- `RESEND_API_KEY` — Resend API key with permission to send from the verified HYNOVA domain.
- `BUSINESS_NOTIFICATION_EMAIL` — the HYNOVA team inbox that should receive new enquiry alerts (the current public contact address is `info@hynovaenterprises.com`; confirm the intended operational inbox before configuring).
- `RESEND_FROM_EMAIL` — a sender identity on a domain verified in Resend, e.g. `HYNOVA Website <notifications@hynovaenterprises.com>` only after that sender/domain is verified.

After configuration, submit a real enquiry in a controlled Preview environment and verify:
1. The D1 row exists with the expected customer request.
2. The notification arrives in the intended HYNOVA business inbox.
3. The customer receives a separate copy at the email address they submitted.
4. The row's `email_notification_status` becomes `sent` only when both messages are accepted; partial/failed delivery is recorded for staff retry.
5. A provider failure leaves the lead intact.

Do not enable or alter Production secrets as part of code review. The Cloudflare operator must configure Production separately after explicit authorization.

## D1 migration

Apply `0004_public_lead_enquiries.sql` to the Preview D1 database first and verify the schema/test submission. Apply it to Production only after review and explicit operator approval. This migration is additive and does not create customer accounts or alter payment tables.
