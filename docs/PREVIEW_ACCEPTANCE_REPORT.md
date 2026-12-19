# Preview acceptance report — procurement lifecycle stage

Branch: `codex/approved-procurement-lifecycle`  
PR: [#13](https://github.com/HYNOVAENTERPRISES/HYNOVA-ENTERPRISES/pull/13)  
Environment: Cloudflare Pages Preview and Preview D1 only.

## Scope and test evidence

This report distinguishes automated checks from live application acceptance. Passing a build or static contract check is not evidence that a complete workflow has been exercised.

| Area | Result | Evidence / limitation |
|---|---|---|
| Type checks | PASS | GitHub Actions run 370 for current head passed. |
| Pages build | PASS | GitHub Actions run 370 for current head passed. |
| Existing enquiry and notification flow | NOT PERFORMED | No live enquiry was submitted because it creates customer data and sends notifications. PR #10 path was not intentionally changed. |
| Enquiry administration/status notifications | NOT PERFORMED | Requires authenticated Preview browser role and controlled test record. |
| Technician application submission/admin | NOT PERFORMED | No test application submitted; no authorized test identities supplied. |
| Authentication/logout and role permissions | PARTIAL | Existing auth path retained; automated financial-role response tests passed for Finance, Dispatch, Technician and cross-organization OWNER cases. Live unauthenticated Preview workflow request correctly returned `Authentication required.` Logout and session-backed role requests were NOT PERFORMED. |
| Tenant isolation | PARTIAL | Automated organization predicate and 403/redaction checks passed. Authenticated cross-tenant D1-backed API attempts were NOT PERFORMED. |
| Supplier discovery/approval | CONTRACT CHECKS ONLY | Candidate discovery and manager approval routes/schema asserted by CI. No supplier records were created or approved. |
| Supplier costs | NOT PERFORMED | No unverified quotations or costs imported. Quote/invoice evidence routes are present; no authorized evidence exists. |
| Quotation creation/versioning | NOT PERFORMED | No controlled lead/site survey/quotation fixture was created. Version-history live test remains outstanding. |
| Commercial assessment | CONTRACT CHECKS ONLY | Existing pricing and commercial-control suites run in CI. Live package assessment not exercised. |
| BOM generation/compatibility/completeness | INCOMPLETE / NOT ACCEPTED | Workflow stores BOM JSON, but package-to-component mappings and a compatibility rules catalogue are not available from supplied sources. Site-specific BOM validation remains a manual technical decision. |
| Procurement approvals | CONTRACT CHECKS ONLY | API requires technical, commercial and funding approvals. No live approval workflow performed. |
| Purchase orders | CONTRACT CHECKS ONLY | Creation and separate management approval guards are implemented. No supplier or purchase order was created. |
| Goods receipt | CONTRACT CHECKS ONLY | Receipt quantity validation and accepted/rejected inventory movement routes exist; no test receipt was recorded. |
| Material dispatch | CONTRACT CHECKS ONLY | Dispatch availability guards and receipt acknowledgement routes exist; no test dispatch was recorded. |
| Project cost reconciliation | CONTRACT CHECKS ONLY | Reconciliation preparation and separate management/Finance approval routes exist; no reconciliation was prepared or approved. |
| Audit history | PARTIAL | New lifecycle writes include event/audit rows; no live end-to-end audit trail was verified. |
| Error handling / rollback | PARTIAL | CI covers migrations and route contracts. Live failure injection and rollback testing were NOT PERFORMED. No destructive rollback was run. |

## Data provenance and controls

- 38 product catalogue records and 67 package rows are seeded from the supplied HYNOVA OPS workbook and Security and Power Packages PDF, preserving them as HYNOVA-published prices.
- Published selling prices are never written as supplier acquisition costs.
- Supplier discovery is separate from approval. No supplier was invented, approved, or linked to a cost. Preview `hynova_supplier_product_cost_history` contains 0 rows.
- No synthetic customer, supplier, quotation, procurement, inventory, or payment records were created.
- The PDF/workbook conflict for GBP setup pricing is preserved and the API blocks quoting that package until management resolves it.
- Deposits do not authorize purchases. Procurement approval, PO approval, and payment verification remain separate.
- Fixed-price packages are not marked up again, and labour is not charged twice when included in a package.

## Migrations

| Migration | Intended Preview effect | Result |
|---|---|---|
| 0017 | Canonical catalogue identity and financial access foundation (stage 1) | APPLIED TWICE previously; both executions succeeded with zero rows written. No legacy product rows were present. |
| 0018 | Supplier discovery and approval records | APPLIED to Preview; candidate and event tables verified, both at 0 rows. |
| 0019 | Published HYNOVA products and package catalogue | APPLIED to Preview; 38 products and 67 packages verified. |
| 0020 | Site survey records and package-to-workflow link | APPLIED to Preview; survey/event tables verified at 0 rows and `project_workflows.selected_package_code` exists. |

No Production migration has been or will be run for this PR.

## Outstanding defects and decisions

1. Package BOM components and validated compatibility mappings are missing. The supplied files do not establish exact compatible SKU-level BOMs; a technical owner must approve them before procurement can be treated as production-ready.
2. GBP setup source prices conflict (workbook KES 20,000 excl. VAT; PDF KES 15,000 one-off). Management must choose the applicable price and VAT treatment.
3. No confirmed supplier quotations, invoice-verified costs, availability, warranty, or supplier relationships have been provided.
4. End-to-end authenticated Preview acceptance needs designated test identities/roles and a synthetic-data isolation plan. Live public enquiry/application notification checks also need a controlled mailbox and agreed test record.
5. Test rollback behavior and concurrency/race conditions remain unverified.
6. No live business flow or authenticated management role was exercised. Preview D1 migrations 0018–0020 are applied and schema/seed counts verified; test records remain to be created in an approved controlled test plan.

## Environment boundary

Preview deployment after the latest application-code changes: [a3698dea](https://a3698dea.hynova-enterprises.pages.dev), built from commit `b6abad9b3d6b22cb4c2522addd061ce878750cb3`, status `success`. Later report-only commits were also deployed successfully; the latest observed build was `33ddd6b7` from `13a637766b396936092efe1d51e74a16c17f9cd0`. Read-only smoke checks on `33ddd6b7`: `/api/health` returned `success:true`; unauthenticated `/api/operations/project-workflows` returned `Authentication required.` Live read-only checks: `/api/health` returned `success:true`; unauthenticated `/api/operations/project-workflows` returned HTTP response body `Authentication required.`

No Production deployment, Production D1 migration/write, secret change, DNS change, or custom-domain change was performed. Production remains untouched.
