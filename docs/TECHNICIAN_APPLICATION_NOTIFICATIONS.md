# Technician application email notifications

Each technician application is persisted to Preview D1 before email delivery is attempted. When the Resend configuration is present, the endpoint sends two separate messages:

- Applicant confirmation to the email address supplied in the application, including the application reference, submitted contact/location details, selected specialities, current review status and next steps.
- Internal notification to `BUSINESS_NOTIFICATION_EMAIL`, including the same summary and instructions to review the full application in the authenticated Operations Portal.

Delivery is tracked independently in `customer_email_status` / `customer_email_error` and `business_email_status` / `business_email_error`. The legacy `notification_status` / `notification_error` fields remain as an aggregate compatibility status: `sent` only when both sends are accepted, otherwise `failed` (or `pending_configuration` when the provider is not configured). An accepted Resend API response indicates provider acceptance, not proof of inbox delivery; verify both mailboxes and Resend events during Preview testing.

The two messages use distinct idempotency keys so a repeated request for the same application reference cannot accidentally collapse the two recipient deliveries into one. The endpoint does not expose the Resend API key to the browser.

Apply migration `0007_technician_application_email_tracking.sql` to the Preview D1 database before deploying/testing this code. Do not apply it to Production without separate explicit approval.
