# HYNOVA Product and Kenyan Market Intelligence

Status: Preview implementation milestone; PR #13 remains Draft and unmerged. This document records what exists, what was added, the research snapshot, and what remains unverified.

## Current Preview verification — 2026-12-19

PR head `e47a461a5377805029adeda97af56d4415cef3c6` passed GitHub Actions (type checks and all readiness/regression suites) and its Cloudflare Pages Preview build succeeded at [e368b2a8](https://e368b2a8.hynova-enterprises.pages.dev). Branch alias: [codex-approved-procurement-l](https://codex-approved-procurement-l.hynova-enterprises.pages.dev). No authenticated product-intelligence browser/API test was performed because the only identity supplied was the Owner account and the browser automation did not have an active Preview session for it.

Migration 0021 was applied to Preview D1 only. Read-back verified 9 evidence sources, 1 candidate product/model mapping, 6 source facts, 7 dated research estimates, 1 source-backed capacity rule, 1 draft BOM with 5 lines, 11 discovered supplier candidates, 0 supplier-cost rows, 0 generated research sessions and 0 intelligence audit events. The D1 had no `d1_migrations` table; the SQL was applied through the D1 query endpoint, so the Wrangler migration ledger does not record 0021. No Production database was contacted.

The deployed code's latest CI run found and fixed two blockers before passing: malformed line breaks in the intelligence routes and a duplicate nullable-auth check in AI context integration. It also fixes fact review audit writes to use the new intelligence ledger (the commercial catalog audit table does not accept a `PRODUCT_FACT` entity) and adds audit events for compatibility review and BOM approval. Live tests of those authenticated mutations remain NOT PERFORMED.

## Repository and branch relationship

PR #13's base `feature/project-procurement-lifecycle` is 23 commits ahead of and 0 commits behind `feature/customer-journey-rebuild`; their merge base is `c59caa3ae67b3f7b2528e764e45a14a825a74996`. The PR branch is 59 commits ahead of and 0 behind that same customer-journey branch. The intended customer-journey history is therefore an ancestor of the procurement branch and is not excluded. The diff from the customer-journey branch adds quotation/procurement foundations, not a replacement customer journey.

## Existing capabilities found before this milestone

- The deterministic `/api/recommend` policy acknowledges one requested service and explicitly returns no BOM or recommendations before survey. It is not a product-sizing engine.
- `/api/ai-agent` already serves customer, technician, supplier and admin conversations through Gemini. Before this milestone it had no product facts, source citations, Kenyan market records, or Google Search grounding. GEMINI_API_KEY existed but did not provide a research evidence store.
- The existing project workflow contains quotation versioning and a BOM JSON field. Commercial assessment checks cost evidence age and cost provenance, but it did not compare exact product model mappings or a compatibility graph.
- Migrations 0017–0020 provide the canonical product catalogue, published price seed, unapproved supplier discovery, site surveys and procurement flow. Public published prices and supplier-confirmed/invoice-verified costs are separated.
- Existing role checks, financial redaction, Paystack integration and PR #10 enquiry notifications remain in place.

## Added intelligence architecture

```mermaid
flowchart LR
  A[Official manufacturer and Kenya sources] --> B[Source registry with URL, publisher, date and review state]
  B --> C[Grounded research session: unreviewed]
  B --> D[Source claims and technical facts]
  D --> E[Technical review]
  E --> F[HYNOVA-approved product facts and compatibility rules]
  B --> G[Dated market listing estimates]
  G --> H[Manual supplier verification]
  H --> I[Separate supplier quote or invoice cost history]
  F --> J[Versioned draft BOM with missing dependencies]
  J --> K[Technical validation and human approval]
  I --> L[Commercial assessment]
  K --> L
  L --> M[Existing quotation/procurement approvals]
```

Migration `0021_product_market_intelligence.sql` adds source and review records, product/model mappings, sourced technical facts, dated market observations, technical rules, versioned BOM templates/lines, grounded research sessions, and append-only intelligence events. AI research is saved with citations as `UNREVIEWED`. A separate person must review sources and facts. Market listing records are stored as `RESEARCH_ESTIMATE`; they never write to supplier cost history or quotation totals. Only the existing quote/invoice verification route creates supplier acquisition-cost records. No AI feature can approve a supplier, BOM, quotation, payment, procurement request or reconciliation.

The existing AI roles can use relevant exact-SKU evidence. Customer answers are limited to technically reviewed/approved facts. Internal technician answers can use clearly labelled source claims. Only management receives reviewed research and dated market estimates; supplier-cost records are never passed into the AI context. The new grounded-research endpoint uses the Gemini Google Search tool, stores only citations and generated text, and fails closed when it receives no HTTPS citations.

## Preview research snapshot — captured 2026-12-19

The initial exact-model mapping is **one candidate**: HYN-SKU-0005, “4-Channel NVR (DS-7104NI-Q1/4P/M)” → Hikvision DS-7104NI-Q1/4P/M. It is explicitly `CANDIDATE`, not technically verified. The catalogue contains 38 HYNOVA-published product identities; the other 37 do not yet have reviewed manufacturer model mappings.

The [Hikvision manufacturer datasheet](https://www.hikvision.com/content/dam/hikvision/products/S000000001/S000000002/S000000007/S000000032/OFR000061/M000000616/Data_Sheet/Datasheet-of-DS-7104NI-Q1_4P_M_Value-7-Series-NVR_V4.73.200_20230404.pdf) states 4 IP inputs, four PoE ports, a shared PoE limit of 36 W, 40 Mbps incoming bandwidth, one SATA interface, and up to 6 TB per disk. It also distinguishes input resolution up to 6 MP from decoding capacity (4 channels at 1080p, 2 at 4 MP, or 1 at 6 MP). These are manufacturer claims recorded as `SOURCE_CLAIM`, not HYNOVA approval. Exact camera compatibility still needs each camera's supported model/codec, bitrate, resolution and PoE draw.

The draft `IP-CCTV-4CH-INITIAL` BOM contains the candidate NVR and explicitly unmapped camera, storage, cabling/termination and mounting dependencies. It also records unresolved monitor, network/remote-access and UPS scope. It is `DRAFT`; the validation endpoint should report unresolved items. It cannot be approved or used for procurement. Survey length, retention, selected camera models and measured load are missing.

Hikvision's [Africa distributor directory](https://pro-av.hikvision.com/africa/Partners/channel-partners/find-a-distributor/) publicly lists Hawkvision Technologies Ltd, I KEN Computers Limited, Sapphire Trading and Marketing Limited and Secure Digital Limited for Kenya. They were entered as `DISCOVERED` candidates only. That public listing is not proof of a current HYNOVA relationship, commercial terms, stock, local warranty or management approval; confirm directly before onboarding.

Seven Kenyan public listings for the exact NVR model were observed. They are market estimates, not supplier quotations or acquisition costs:

| Public seller listing | Listed KES | VAT basis shown | Listing claim at observation | Evidence |
|---|---:|---|---|---|
| Novatech Technologies | 10,200 | Ex VAT | In stock | [Product listing](https://novatechtechnologies.co.ke/product/hikvision-4-ch-mini-1u-4-poe-nvr-ds-7104ni-q1-4p-m/) |
| Urbanlink Computers | 11,500 | Not stated | In stock | [Product listing](https://urbanlinkcomputers.co.ke/product/hikvision-ds-7104ni-q1-4p-m-4ch-poe-nvr-kenya/) |
| Incountry Distribution | 9,750 | Not stated | In stock; Kenya-wide delivery claim | [Product listing](https://incountrydistribution.co.ke/product/hikvision-ds-7104ni-q1-4p-m-nvr/) |
| Qyvea | 15,550 | Not stated | Ready-to-ship; delivery/returns claims | [Product listing](https://qyvea.co.ke/products/hikvision-ds-7104ni-q1-4p-m-4-ch-mini-1u-4-poe-nvr-1649) |
| Encom Digital | 12,950 | Ex VAT; page also shows KES 15,022 incl. 16% VAT | Seller says confirm price and availability | [Product listing](https://shop.encom.africa/p/hikvision-ds-7104ni-q1-4p-m/) |
| Aiconic Computers | 9,850 | Not stated | Fast delivery and one-year warranty claims | [Product listing](https://aiconiccomputers.co.ke/product/hikvision-ds-7104ni-q1-4p-m-4-channel-nvr/) |
| Dial a Deal | 7,500 | Not stated | Manufacturer warranty and Kenya delivery claims | [Product listing](https://dialadeal.co.ke/p/hikvision-ds-7104ni-q1-4p-m-4-channel-poe-nvr/) |

Every listing is dated 2026-12-19 and saved with source URL, exact model identity, VAT basis, availability/terms claim and `RESEARCH_ESTIMATE` status. The range is not directly comparable because several pages omit VAT basis and sellers' availability/warranty/delivery statements are not independently verified. HYNOVA's initial published price for HYN-SKU-0005 is KES 9,500 ex VAT; this source-to-market spread is a management review signal, not an automatic repricing instruction.

## SKU and BOM progress

- HYN-SKU-0005 has one candidate manufacturer mapping and six manufacturer-stated facts. All remain source claims pending technical review.
- One source-backed NVR capacity rule is recorded. It does not claim compatibility with any specific camera.
- One draft four-channel IP CCTV BOM identifies both mapped and unmapped dependencies. It is intentionally not quote-ready.
- The remaining 37 catalogue identities have no manufacturer model mapping from the supplied workbook name alone. Each needs model-level source research and HYNOVA technical confirmation.
- No package BOM is approved or associated automatically with the published package catalogue.

## Confidentiality, approval and data boundaries

- Public customer assistant: only technical facts that have received technical or HYNOVA approval. No market prices, supplier candidates, private quotes or costs.
- Technician assistant: sourced fact status and citation are visible; no supplier price/cost, margin, payment or reconciliation data.
- Supplier assistant: no competitor list, customer data, supplier costs or other vendors' terms.
- Management research endpoint: citations and dated public-market estimates; no automatic interpretation as supplier quote or approved cost.
- Cross-tenant isolation is still enforced by existing authentication/session and organization predicates. New intelligence endpoints pin reads/writes to `PLATFORM_ORGANIZATION_ID`; unauthorized role tests remain required.

## Outstanding decisions and work

1. Verify HYN-SKU-0005 mapping against the source workbook/model variant; approve the NVR fact set only after technical review.
2. Identify exact camera models and validate channel/resolution/codec, total bitrate and per-camera PoE draw within the recorder's limits.
3. Calculate storage only after customer retention and recording mode requirements are agreed.
4. Confirm required camera count, cable route lengths, terminations, mounting and weather exposure from a site survey.
5. Decide monitor, remote-access/internet and UPS scope; confirm any electrical/surge-protection requirements with a qualified technician and applicable Kenyan rules.
6. Management must decide whether the KES 9,500 HYNOVA price remains current after reviewing the non-comparable public listings. No accepted quote was changed.
7. Confirm seller current stock, tax basis, warranty terms, delivery counties, returns and after-sales directly. No discovered candidate has been approved.
8. Provide distinct Owner/Admin, Finance, Operations/Dispatch and Technician Firebase test identities and a second-tenant test identity before claiming authenticated cross-role acceptance. The only provided identity so far is `info@hynovaenterprises.com`, which is the Owner identity; it cannot prove role isolation.
9. Full authenticated Preview acceptance is tracked separately in `docs/PREVIEW_ACCEPTANCE_REPORT.md`. Enquiry/technician submissions that send email notifications require a controlled test mailbox and explicit go-ahead before submission.

## Commercial decision intelligence — product direction

The competitive capability is a source-backed decision workflow, not a general chatbot. For a CCTV request, the platform should assemble a decision packet that connects:

1. **Customer/site requirement** — use, coverage, environment, retention, connectivity, power, access and survey measurements. Unknowns remain explicit questions.
2. **Technical design** — exact manufacturer model identities, compatibility evidence, channel/bandwidth/PoE/storage constraints and alternatives with reasons.
3. **Complete BOM** — SKU, quantity rule, dependency, source, confidence and unresolved item for each required component. Labour is charged once; package-included installation is not added again.
4. **Kenyan market comparison** — dated source observations with exact product identity, KES/VAT basis, geography, source claims about stock/delivery/warranty and a verification/confidence status. Public listings remain research estimates.
5. **Commercial assessment** — distinguish HYNOVA-published selling price, market estimate, supplier-confirmed quote, invoice-verified acquisition cost, and AI recommendation. Apply configured VAT, markup, contribution, deposit and balance rules without changing an accepted quote.
6. **Risk and decision record** — missing materials, price spread, delivery and warranty uncertainty, technical dependencies, source age and confidence. Present management choices with evidence and preserve the decision, approver and reason in the audit trail.

The agent may research, calculate, compare and recommend. It cannot promote an estimate into an acquisition cost, approve a supplier, alter an accepted quotation, authorize a purchase from a customer deposit, or approve a payment/reconciliation. An authorized person must explicitly verify each commercial input and approve each controlled transition.

The current CCTV example is deliberately a decision packet in progress, not a quote-ready design: the candidate recorder is identified, but camera compatibility, retention/storage, measured cable route, mounting/environment, monitor/network/remote access and backup power remain unresolved. Research should first close those evidence gaps; it must not turn the incomplete draft into a commercial offer.

### Runtime research dependency

Preview's management research UI calls the grounded-research endpoint, which requires `GEMINI_API_KEY`. At this check the Preview variable list did not contain that name. Research-provider calls were therefore **NOT PERFORMED**. Configure the key only as a Preview encrypted secret before testing this capability; do not put it in Wrangler vars, Git, or reports. The existing source-backed market observations are stored research data and do not prove that live Google Search grounding is configured.
