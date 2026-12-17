# Migration notes

The applied migration 0001 defines the multitenant D1 schema. Legacy `otp_verifications` and `otp_rate_limits` tables remain in place and are unused by Google-only authentication. Keep them; this change does not drop tables or include a destructive migration.


Migration 0004 adds public lead enquiries and IP-hash rate limiting. It is additive and does not create a customer login or alter existing payment tables. Apply it to Preview first; Production application is a separate Cloudflare operator action requiring explicit approval. See [PUBLIC_LEAD_NOTIFICATIONS.md](../docs/PUBLIC_LEAD_NOTIFICATIONS.md) for email setup and verification.

Migration 0005 adds the HYNOVA Technician Application registry. It stores application data in D1 and exposes it only through authenticated HYNOVA operations endpoints. It also creates configurable HYNOVA Technician compensation bands and saved project-calculation records, with approval reasons for rate overrides and additional hours. It intentionally does not accept identity-document uploads; configure and security-test private object storage and document authorization before collecting identity files.
