# HYNOVA Preview end-to-end test runbook

## Release boundary

- Target only the Cloudflare Pages **Preview** environment and its D1 database `hynova-enterprises-preview`.
- Do not merge PR #9, deploy Production, run Production migrations, change DNS, enable live Paystack, or transfer money.
- Test customer and technician identities must be fictitious. Use a test-only mailbox/domain and test phone values that are not assigned to real people.
- Preview D1 is authoritative. Do not use Google Sheets as the transaction store.

## 1. Deploy the correct commit to Preview

Deploy the latest head of branch `feature/customer-journey-rebuild` only after the CI run for that exact commit passes. Record the deployed commit SHA and confirm it matches the branch head. A successful earlier CI run does not validate a later commit.

Before testing authentication and checkout, verify the Preview environment has the six public `VITE_FIREBASE_*` client configuration values for the dedicated `hynova-preview-project`, server-side `FIREBASE_PROJECT_ID` set to that same project, the Preview administrator UID in `PLATFORM_ADMIN_UIDS`, and a genuine Paystack **test-mode** secret in `PAYSTACK_SECRET_KEY`. Confirm the Preview hostname is listed under Firebase Authentication authorized domains. Treat encrypted secret values as write-only: verify them through controlled Preview runtime tests, never by printing or exposing them. Preserve all existing variables when changing environment configuration.

After deployment, record the Pages deployment ID, URL, commit SHA, and the Preview D1 binding target. Confirm that the binding named `DB` points to `hynova-enterprises-preview`, not Production.

## 2. Verify and apply Preview migrations

Use the Cloudflare D1 dashboard or the project's configured Wrangler workflow to inspect the Preview migration history. Preview migrations 0001 through 0006 were previously confirmed applied. Migrations 0007 and 0008 are newly added for independent technician email tracking and safe application retry/idempotency.

Apply in this order, to Preview only:

1. `migrations/0007_technician_application_email_tracking.sql`
2. `migrations/0008_technician_application_idempotency.sql`

Do not apply 0005 or 0006 to Production. Verify migrations 0007 and 0008 are applied and that `technician_applications` includes `business_email_status`, `business_email_error`, `customer_email_status`, and `customer_email_error`, and `submission_key` with its unique partial index, in addition to the existing application/workflow tables. Confirm a repeated POST with the same submission key returns the original application reference and does not send duplicate emails.

Confirm Preview runtime values exist: `FIREBASE_PROJECT_ID`, `PLATFORM_ADMIN_UIDS`, `PLATFORM_ORGANIZATION_ID`, and D1 binding `DB`. Gemini is optional for this deterministic scope check. Resend is not required for D1 persistence; if not configured, notification status must remain explicit and must not be reported as delivered.

## 3. Prepare test-only records

Use the public guided customer journey to submit this fictitious enquiry:

- Name: HYNOVA Preview Test Customer
- Phone: a reserved/test-only number controlled by the operator
- Email: a test mailbox controlled by the operator
- Service: CCTV installation
- Request: "Preview-only test. Install the published 4-camera analog Smart Hybrid Light CCTV package at a fictitious small office in Westlands. Confirm camera locations and cable routes during the site survey."
- County: Nairobi
- Town: Westlands

Record the generated `HYN-ENQ` reference. Verify the lead appears in the authenticated HYNOVA Website Enquiries inbox and is stored in Preview D1.

Submit a separate fictitious HYNOVA Technician Application using a test identity and test contact details. Review its qualifications according to the normal test procedure, set it to APPROVED, then use **Create active technician record**. Verify the generated `HYN-TECH` ID appears in the active technician directory. Do not approve a real applicant merely to facilitate this test.

## 4. Execute the transaction

In **HYNOVA Central Command → Quotes & Project Workflow**:

1. Select the test enquiry and run **Preliminary scope check**. Confirm it returns `survey_required` and does not invent a bill of materials, quantities, or a price.
2. Enter the verified test scope. For this fictitious test, select the published 4-camera analog Smart Hybrid Light package: KES 29,000 before VAT. Enter KES 29,000 as the package/equipment subtotal and KES 0 as additional labour because the published CCTV package already includes cabling, installation and labour. The test quote should show VAT KES 4,640 and total KES 33,640. Do not add the CCTV per-camera labour guide a second time.
3. Prepare the quotation, generate and inspect the PDF, then select **Approve & issue quote**.
4. Open the customer quote link in a separate private browser session and accept it. Confirm the workflow changes to `CUSTOMER_ACCEPTED` and that the linked quote record changes to Accepted.
5. Assign the newly onboarded test technician as HYNOVA Professional with 4 approved hours. At the current configured KES 650/hour and 25% platform fee (KES 750 minimum), expected technician payout is KES 2,600 and HYNOVA platform fee is KES 750.
6. Mark work started. Submit completion notes and a test-only HTTPS evidence URL. The current implementation stores an evidence link; it does not upload files into private object storage or validate the linked file's contents.
7. Open the customer completion link in the separate test browser and confirm completion.
8. Verify the workflow becomes COMPLETED, payout status is `CALCULATED_PENDING_FINANCE`, technician payout is KES 2,600, and the HYNOVA platform fee is KES 750. Confirm the linked row exists in `technician_project_calculations` and the workflow event history records the lifecycle transitions.

No Paystack transaction or technician funds transfer should occur during this test.

## 5. Evidence required before declaring success

Capture:
- Preview deployment URL, deployment ID and commit SHA.
- Preview migration history showing 0004, 0005 and 0006.
- Test lead reference and technician reference.
- Quote PDF and quote acceptance confirmation.
- Operations board status at each stage.
- Completion evidence link and customer confirmation.
- Final D1 workflow row, event history and technician calculation row.
- CI run URL and result.

The transaction is successful only if every stage above is completed against the deployed Preview application and Preview D1. A passing CI run or local calculation test alone is not an end-to-end demonstration.

## Known Preview verification boundaries

- Real email delivery is not verified unless Resend is configured with an encrypted Preview secret, verified sender and test recipient.
- Evidence currently consists of HTTPS links, not private R2 uploads. Configure and security-test private evidence storage before production use.
- Technician payout is calculated and queued for Finance; this workflow does not make a payment.
- Do not use Production data or real customer/technician identities in the demonstration.


## 6. Quotation commercial safeguards (Preview only)

After deploying the matching quotation-commercial-controls code, apply `migrations/0012_quotation_commercial_controls.sql` to Preview only. Confirm the new `project_workflows` columns and `hynova_product_cost_catalog` table exist before creating a new quote.

Then use the management-only “Sync product cost catalogue to D1” action in the Project Workflow board to import the current administrator-maintained product cost database. The D1 API checks that each BOM SKU exists and is active. For `approved_catalogue`, the item name, category, supplier, unit cost and verification date must match D1. For `supplier_quote`, a current supplier quote reference is required. Catalogue entries older than 30 days are stale and cannot pass approved-catalogue validation.

For every draft quotation:
- Record a complete BOM with SKU, item, category, supplier, quantity, verified unit cost, cost source and a verification date no older than 30 days. If no physical materials are required, record an explicit no-materials declaration and reason.
- Record total direct project cost and the cash required before procurement/delivery/installation.
- Confirm the quote contribution is at least 20% of the pre-VAT selling subtotal. This is mathematically equivalent to the approved 25% markup on direct cost.
- Confirm the 70% deposit (calculated on the VAT-inclusive total) covers the verified upfront cash requirement. If not, obtain a documented management exception before issue.
- Toggle pricing uncertainty, unresolved technical risk and unusual expenditure separately. Each flag must require a supporting note and must block quote issue until management approves with a separate reason.
- The 30% balance is due on completion/sign-off.
- A draft with an incomplete or invalid BOM cannot be approved, including by management. A complete BOM with a contribution or deposit exception requires OWNER, ADMIN or EXECUTIVE approval with a recorded reason.
- Reassess an existing draft with a documented change reason. Confirm the previous version is saved in `project_quote_versions`, the current version increments, and any previous management exception approval is reset. Confirm the customer PDF displays the current version.
- Verify a SALES/OPERATIONS user cannot retrieve internal profitability data; OWNER/ADMIN/EXECUTIVE/FINANCE can retrieve it. Customer PDFs/pages must not reveal direct costs, supplier costs, technician hourly rates, contribution, margin or approval rationale.
- After customer acceptance and technician assignment, open the technician brief. Confirm it includes approved scope, customer/site details, technician assignment, approved hours and BOM quantities, but omits supplier, unit cost, direct cost, contribution, margin and commercial approval rationale.

Use fictitious Preview data only. Do not apply this migration or deploy these changes to Production without separate explicit approval.
