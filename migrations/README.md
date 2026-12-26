# Migration notes

- `0001_cloudflare_multitenancy.sql` defines the multitenant D1 schema.
- `0002_seed_platform_organization.sql`, `0003_paystack_invoices.sql`, and `0004_public_lead_enquiries.sql` add the platform tenant, payment, and public enquiry schema.
- `0005_organization_invites_executive_role.sql` rebuilds `organization_invites` to include the `EXECUTIVE` invitation role. It was manually applied and verified on the Preview D1 database on 2026-12-26. Do not rerun it on Preview. Production has not been migrated; a separate production approval and migration window are required.

Legacy `otp_verifications` and `otp_rate_limits` tables remain in place and are unused by Google-only authentication. Keep them; no migration in this sequence drops those tables.
