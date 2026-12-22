# HYNOVA Staff / Operations Portal — Preview

This branch is based on the Production mainline after the December 22, 2026 release. It is isolated from Production and is intended for staff-portal implementation and verification.

## Preview scope
- Verify the existing staff/admin entry point and authentication hand-off.
- Bring forward the operations inbox, technician application review, and project workflow board from the legacy PR #9 in small, reviewed changes.
- Keep authorization enforced by the server. A client-side role selection is never an authorization decision.
- Preserve audit events for staff actions.
- Do not use real customer, technician, or payment data in Preview.

## Release safeguards
- Preview uses the dedicated `hynova-enterprises-preview` D1 database.
- Do not apply migrations to Production from this branch.
- Do not change Production DNS, secrets, D1 bindings, or Paystack configuration.
- No merge or Production deployment without explicit approval.
- Completion evidence and identity-document handling must remain disabled until private storage and authorization are implemented and tested.

## Initial test checklist
1. Open the Cloudflare Pages branch preview URL.
2. Confirm the public website loads and the staff/admin portal entry point is reachable.
3. Test sign-in only with an authorized Preview staff account.
4. Confirm an unauthorized account cannot load staff data or call staff APIs.
5. Confirm sign-out clears the session.
6. Record any missing Preview Firebase or staff-role configuration before enabling further workflows.

## Current implementation status
This initial deployment is a clean Production-code baseline for safe Preview testing. It does not claim that the complete staff portal is finished. Portal modules and their server-side authorization will be added and tested incrementally before any Production release.
