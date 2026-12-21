# Preview acceptance report — procurement lifecycle stage

Branch: `codex/approved-procurement-lifecycle`  
PR: [#13](https://github.com/HYNOVAENTERPRISES/HYNOVA-ENTERPRISES/pull/13)  
Environment: Cloudflare Pages Preview and Preview D1 only.

## Scope and test evidence

This report distinguishes automated checks from live application acceptance. Passing a build or static contract check is not evidence that a complete workflow has been exercised.

| Area | Result | Evidence / limitation |
|---|---|---|
| Type checks | PASS | GitHub Actions run 50472953857 on head `e47a461a5377805029adeda97af56d4415cef3c6` passed. |
| Pages build | PASS | GitHub Actions run 50472953857 passed; Cloudflare Pages Preview build for the same head completed successfully. |
| Existing enquiry and notification flow | NOT PERFORMED | No live enquiry was submitted because it creates customer data and sends notifications. PR #10 path was not intentionally changed. |
| Enquiry administration/status notifications | NOT PERFORMED | Requires authenticated Preview browser role and controlled test record. |
| Technician application submission/admin | NOT PERFORMED | No test application submitted; no authorized test identities supplied. |
| Authentication/logout and role permissions | PARTIAL | Automated financial-role response tests passed for Finance, Dispatch, Technician and cross-organization OWNER denial. Live authenticated session/role checks and logout are NOT PERFORMED: only `info@hynovaenterprises.com` (Owner) was provided, and the browser automation could not establish that account's Preview session. No roles or memberships were changed. |
| Tenant isolation | PARTIAL | Automated organization predicate and 403/redaction checks passed. Authenticated cross-tenant D1-backed API attempts are NOT PERFORMED because no second-tenant test identity was provided. |
| Supplier discovery/approval | CONTRACT CHECKS ONLY | Candidate discovery and manager approval routes/schema asserted by CI. No supplier records were created or approved. |
| Supplier costs | NOT PERFORMED | No unverified quotations or costs imported. Quote/invoice evidence routes are present; no authorized evidence exists. |
| Quotation creation/versioning | NOT PERFORMED | No controlled lead/site survey/quotation fixture was created. Version-history live test remains outstanding. |
| Commercial assessment | CONTRACT CHECKS ONLY | Existing pricing and commercial-control suites run in CI. Live package assessment not exercised. |
| BOM generation/compatibility/completeness | PARTIAL / NOT ACCEPTED | New intelligence schema includes one candidate NVR mapping, six source claims, one capacity/dependency rule, and one five-line draft CCTV BOM. Preview validation/approval API calls were NOT PERFORMED in an authenticated browser. The BOM remains DRAFT with unresolved camera, storage, cable, mounting, monitor, network and UPS dependencies. |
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
- No synthetic customer, technician, quotation, procurement, inventory, or payment fixtures were created. The additive intelligence migration seeds research-only product/source/market records; it does not create genuine business transactions or approved costs.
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
| 0021 | Product/market evidence registry, model mappings, source facts, compatibility rules, draft BOMs, research sessions and audit ledger | APPLIED to Preview D1 only. Read-back: 9 sources, 1 candidate SKU/model mapping, 6 source facts, 7 research-estimate prices, 1 source-backed capacity rule, 1 DRAFT BOM with 5 lines, 11 discovered supplier candidates, 0 supplier-cost rows, 0 research sessions and 0 audit events. No Production migration was run. The D1 had no `d1_migrations` ledger table; 0021 was applied as the migration SQL through the D1 query endpoint, so Wrangler migration history was not established. The SQL is additive/idempotent. |

No Production migration has been or will be run for this PR.

## Product intelligence Preview implementation

- Added an evidence store and API/UI for source-backed technical facts, source review, Google Search-grounded research sessions, dated Kenyan public listing estimates, candidate model mappings, compatibility rules and versioned BOM templates.
- Management research and market endpoints are role-gated to the HYNOVA organization. Customer AI context reads only technically reviewed/HYNOVA-approved facts; public price estimates, supplier costs and internal margins are excluded from customer and technician assistance. The AI never approves a supplier, BOM, quote, purchase, payment or reconciliation.
- Listed prices remain `RESEARCH_ESTIMATE`; they are not supplier quotes or acquisition costs. The current seven public listing observations are dated 2026-12-19, exact-model identified, source-linked, and explicitly unverified for stock/terms/warranty. No supplier cost history row was added.
- The initial source-grounded exact-model progress is limited to HYN-SKU-0005 / Hikvision DS-7104NI-Q1/4P/M as a candidate mapping. The manufacturer's 4-input, 40 Mbps, 36 W shared PoE, 1 SATA/up-to-6 TB claims remain `SOURCE_CLAIM`, not HYNOVA technical approval. See [Product Intelligence Architecture](PRODUCT_INTELLIGENCE_ARCHITECTURE.md) for research sources, listing observations, the full unresolved BOM, and management decisions.
- Automated product-intelligence provenance and route-contract assertions passed in GitHub Actions; these are static regression checks, not role-permission execution tests. Live authenticated intelligence UI/API, privacy-role, cross-tenant and error/rollback tests are NOT PERFORMED. The one provided account is Owner-only; additional distinct Preview roles and a second tenant are required. The live grounded-research route also requires `GEMINI_API_KEY`; Preview secret presence and provider behavior were NOT VERIFIED.
- Preview D1 read-only verification confirms 0 supplier acquisition cost records; all market observations remain research estimates.

## Outstanding defects and decisions

1. Package BOM components and validated compatibility mappings are missing. The supplied files do not establish exact compatible SKU-level BOMs; a technical owner must approve them before procurement can be treated as production-ready.
2. GBP setup source prices conflict (workbook KES 20,000 excl. VAT; PDF KES 15,000 one-off). Management must choose the applicable price and VAT treatment.
3. No confirmed supplier quotations, invoice-verified costs, availability, warranty, or supplier relationships have been provided.
4. End-to-end authenticated Preview acceptance needs separate Owner/Admin, Finance, Operations/Dispatch, Technician, Customer and second-tenant test identities. Only the Owner email `info@hynovaenterprises.com` was provided; it cannot prove separation between roles or tenants. Do not change its role. Live public enquiry/application submissions also send email notifications and require a controlled test mailbox and explicit action-time go-ahead.
5. Test rollback behavior and concurrency/race conditions remain unverified.
6. No live authenticated business flow was exercised. Migrations 0018–0021 are applied to Preview only; migration 0021's schema and research seed counts are verified. No operational test fixtures or business records were created.

## Environment boundary

Latest Preview deployment: [df65fefc](https://df65fefc.hynova-enterprises.pages.dev), built from docs-only head `3cc54617de4842738396c43bf2976395b2386106`, status `success`. Application code is the same as [e368b2a8](https://e368b2a8.hynova-enterprises.pages.dev), built from `e47a461a5377805029adeda97af56d4415cef3c6`. Stable branch Preview alias: [codex-approved-procurement-l](https://codex-approved-procurement-l.hynova-enterprises.pages.dev). Preview URLs are publicly reachable unless an existing access policy restricts them; that policy was not verified. Authenticated browser sign-in and live workflow/API tests on this build are NOT PERFORMED.

No Production deployment, Production D1 migration/write, secret change, DNS change, or custom-domain change was performed. Production remains untouched.

## Recheck addendum — environment, migration ledger and research

This addendum supersedes older statements in this report where they conflict with the recheck below. It does not convert contract tests or data inspection into authenticated end-to-end acceptance.

| Check | Actual result |
|---|---|
| Preview `GEMINI_API_KEY` | **ABSENT** from the Pages Preview variable-name/type list. No secret value was read. Live Google Search-grounded research and provider behavior are **NOT PERFORMED**. Required setup to test: add `GEMINI_API_KEY` as a Preview encrypted secret, then deploy Preview and execute the management research flow. |
| Preview D1 migration 0021 objects | **PRESENT**: all 9 `hynova_*` tables and 4 expected indexes were found. |
| Wrangler migration ledger | **ABSENT**: no `d1_migrations` table. No migration or bookkeeping write was performed during this recheck. Do not run Wrangler apply until all historical migration files have been compared with Preview and the missing history can be reconciled safely; see [migration notes](../migrations/README.md). |
| Preview build | Last observed successful deployment `8cef2784` was for docs/code head `7011336820992432db28694a97533edd164f04ac`. Subsequent documentation commits may trigger a newer Preview build; verify its completion before using the updated report as deployment evidence. |
| Authenticated application flows | Still **NOT PERFORMED**. `info@hynovaenterprises.com` is the only supplied identity and is Owner-only. It cannot establish Finance, Operations/Dispatch, Technician, Customer or second-tenant permissions. No role or membership was changed. |
| Enquiry/application notifications | **NOT PERFORMED** against live recipients. No isolated notification sink or controlled mailbox was available in this recheck. |

The existing repository implementation and CI checks provide contract/regression evidence only. The central product-intelligence goal is an evidence-backed commercial decision packet: exact technical design and compatible alternatives, complete SKU-level BOM, dated and qualified Kenyan listings, cost/price provenance, uncertainties/risks, and a human-reviewed commercial recommendation. Current 4-channel CCTV state remains a DRAFT with unresolved camera/storage/cable/mounting/network/monitor/UPS inputs; it is not quote-ready. No market estimate was promoted to supplier-confirmed cost or used to change an accepted quotation.

Production remains untouched: no Production deployment, Production D1 migration/write, secret update, DNS change or domain change was performed.

### Existing Google OAuth tab observation

During browser inspection, an already-open Firebase Google account chooser showed a pending OAuth request whose URL included Drive and Sheets scopes. No account was selected and no consent was submitted. The tab was pre-existing and not launched from the latest Preview build, so this is **not** proof that current Preview code still requests those scopes; it is a warning requiring a fresh Preview sign-in check. If a newly initiated Preview flow also includes Drive/Sheets scopes, treat that as a defect and resolve the actual source before accepting Google-only sign-in.
