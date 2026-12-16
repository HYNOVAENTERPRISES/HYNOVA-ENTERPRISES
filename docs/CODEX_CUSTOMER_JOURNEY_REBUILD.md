# Codex implementation brief: HYNOVA customer journey rebuild

## Objective

Rebuild the **public customer-facing website journey** so an ordinary Kenyan household or small-business customer can understand the service, complete one small action at a time, get a strictly request-grounded preliminary sizing/quote indication, and send the captured requirements to HYNOVA for a site survey and human follow-up.

This is a UX and workflow redesign, not a broad platform rewrite. Treat the existing HYNOVA operating model and the constraints below as binding. Before coding, inspect the current implementation and existing operational prompt/instructions in the repository and project context. If an authoritative instruction conflicts with this brief, stop and report the exact conflict rather than silently choosing.

## Non-negotiable architecture and release constraints

- Preserve Cloudflare Pages + Cloudflare D1. D1 remains authoritative for operational records, customer records, quote/invoice/payment state and audit history.
- Do not migrate to PostgreSQL or introduce another database.
- Do not use Google Sheets as the live system of record. Sheets may remain a transitional reference/import/reconciliation surface only.
- Do not modify Paystack invoice/payment logic, payment security, production secrets, DNS, Cloudflare settings, or deployment configuration as part of this work.
- Keep Paystack in test mode. No live payment activation, transfers/splits, automated refunds, or technician payment flows.
- Preserve existing internal staff/admin/technician/supplier/partner portals and role-based access unless a directly necessary change is identified and separately justified.
- Never commit workbooks, credentials, tokens, API keys, customer personal data, or production exports.
- Do not invent an email service or send credentials to the browser. Inspect the existing stack and propose the smallest secure server-side notification integration. If no provider/configuration exists, implement a clean provider interface and document the exact Cloudflare encrypted secrets/configuration the operator must add; do not pretend email delivery works until tested.
- Keep changes on this branch. Do not merge or deploy.

## Customer journey: simple, sequential, low-friction

The public site should lead with a clear explanation of what HYNOVA does and one primary action such as **Start with what you need** / **Get sizing guidance**. Do not put all technical details, budget tiers, system specs, AI chat, operational dashboards, and multiple competing calls to action in front of a first-time visitor.

Build a mobile-first, accessible, plain-language, step-by-step discovery flow. Show one decision/action per step, with a clear progress indicator, Back and Continue controls, and only reveal the next step after the current step is validly completed. Preserve answers when navigating back. Avoid long forms and jargon. Use Kenyan context and KES, with simple English; add Kiswahili only where already supported or straightforward.

Suggested sequence (adapt only where existing HYNOVA operating prompt requires):
1. **What do you need help with?** One primary service need selected by the customer (e.g. solar/backup power, CCTV/security, internet/networking, access/gates, other). Do not preselect a service.
2. **Tell us what you want to achieve.** Plain-language options and optional short free-text. Preserve the customer's exact words.
3. **Where is the property?** County/town first; exact address/map pin optional and only when needed for a survey.
4. **A few property details.** Ask only relevant sizing inputs for the chosen category. Use progressive questions; do not show solar load questions to a CCTV-only customer, etc.
5. **Budget (optional or asked only if operationally necessary).** Do not force an assumed budget or silently treat an empty budget as KES 100,000. Allow “not sure yet”.
6. **Contact details and permission to follow up.** Name and phone required for follow-up; email optional unless required by the agreed workflow. Obtain clear consent for contact/notification and state how data will be used.
7. **Review and submit.** Summarize only what the customer supplied. Clearly label any computed sizing as preliminary and subject to site survey.
8. **Next step.** Save the enquiry to D1/internal Operations Portal, show a clear reference/confirmation, and offer a WhatsApp handoff with a prefilled message containing the customer's actual answers and preliminary sizing/quote reference. The customer can request a site survey. Do not claim a survey is booked until the booking is actually recorded/confirmed.

Customers should be able to leave the discovery flow at any point without creating an account. No login wall for browsing, discovery, sizing, enquiry submission, or requesting a callback/survey.

## Strict recommendation and sizing policy — critical

The customer reported that the current AI recommends things they never requested. Fix this as a correctness issue, not just prompt wording.

1. **Explicit intent only.** Recommendations may cover only the service category/categories the customer explicitly selected or described. Never add CCTV to a solar request, solar to a CCTV request, networking to a gate request, or any other cross-sell unless the customer explicitly asks for it.
2. **No inferred requirements.** Do not infer appliances, loads, camera counts, property size, coverage areas, device quantities, brands, accessories, internet plans, or future phases from property type, budget, county, or demographic assumptions. Ask a follow-up question or mark unknown.
3. **No fabricated scope.** Every recommended line item must map to (a) a stated customer requirement and (b) an approved, active product/service catalog entry. No invented product, brand, SKU, price, availability, warranty, performance, or delivery promise.
4. **No forced package tiers.** Do not automatically return three packages or a “recommended” tier if the evidence is insufficient. Show only the requested scope. If the system cannot calculate a reliable size from provided inputs, say so plainly and invite the customer to request a survey.
5. **Strict budget behavior.** Budget is a ceiling/constraint, not permission to add items or downgrade into a different category. Never fill unused budget with extra equipment. If the requested scope cannot fit, explain the shortfall and offer a human consultation—not unrelated alternatives.
6. **Traceability.** Persist the original user answers, normalized requested categories, inputs used, assumptions (ideally none), catalog item IDs/SKUs, calculation version, and generated result. Display concise “Based on what you told us” reasoning. Any uncertainty must be explicit.
7. **Human approval.** Preliminary sizing is not an engineering design or final quote. Final scope, site conditions, quantities, pricing, compliance, and quote approval remain with HYNOVA staff/qualified survey personnel.
8. **Safe fallback.** If the request is ambiguous, conflicting, outside supported categories, or catalog data is missing, ask one targeted clarification or create a manual-review lead. Never guess.
9. **Testing.** Add regression tests proving:
   - Solar-only request never includes CCTV, gates, networking, or unrelated services.
   - CCTV-only request never includes solar or unrelated services.
   - Gate/access-only request never includes other categories.
   - A multi-category recommendation includes only categories the customer explicitly selected.
   - Missing loads/coverage/quantities produce questions or “survey required”, not fabricated values.
   - A low/high budget never changes the requested service category or adds products.
   - Unknown/ambiguous request produces no invented BOM.
   - Every displayed line item is traceable to an approved catalog record and stated requirement.

Inspect and correct the server-side recommendation engine and API validation; do not rely on client-side filtering alone. Preserve existing pricing integrity and catalog controls. Add deterministic tests around the engine, API, and UI output.

## Lead capture and Operations Portal workflow

- Enquiry submission must create a durable D1-backed lead/enquiry record and make it visible in the existing internal Operations Portal for authorized staff.
- Do not use React component state, localStorage, or Google Sheets as the only persistence mechanism.
- Capture a stable enquiry reference, created timestamp, source/channel, customer contact, county/town, requested service(s), exact request text, step answers, preliminary sizing/result, budget if provided, consent, and follow-up status.
- Use validation, rate limiting/abuse protection, safe server-side input handling, and auditability. Avoid exposing public endpoints for internal record reads or updates.
- Add a clear internal follow-up state such as New → Contacted → Survey Requested/Booked → Survey Completed → Quote Prepared → Converted / Closed, but align it with the existing operational prompt and current portal state machine rather than creating a competing workflow.
- Notify the configured HYNOVA business email when a new enquiry is successfully saved. Notification failure must not lose the lead; persist first, then notify, record delivery status, and make retries safe/idempotent. Do not expose recipient configuration or mail secrets to the client. Use the established business email if configured in repository/runtime; otherwise document the required operator setup.
- Do not claim email notification was tested unless a real end-to-end delivery test is completed.
- Keep the WhatsApp handoff optional and user-initiated. Build the message from the saved enquiry data and URL-encode the assembled message. Do not put private/internal notes or unnecessary personal data into the message.

## Account creation: only after customer conversion

- Public visitors and leads do not need an account.
- An enquiry or survey request alone must not automatically create a full customer account.
- Define the conversion trigger using the existing HYNOVA operational prompt/state machine (for example, staff converts a qualified lead/accepted quote into a customer). At that point, invite the customer to create/access their account.
- Support email/password signup/login and Google sign-in through the existing Firebase Authentication setup. Do not create a second auth system or store plaintext passwords.
- Verify Firebase ID tokens server-side as already implemented; preserve D1 membership/tenant authorization. A successful Google login must not bypass organization/customer authorization.
- Account creation must link to the existing D1 customer record, not create duplicate customers. Include secure invite/claim flow, token expiry, replay protection, and tests.
- Existing customer account login and Paystack invoice access should continue to work. Do not expose staff portals to customers.

## Public site information architecture

Simplify the public site to a focused set of pages/sections:
- Home: what HYNOVA does, who it helps, trust/coverage, one primary discovery action, one contact alternative.
- Guided discovery/sizing: sequential flow described above.
- How it works: short steps (share need → preliminary sizing → survey → final quote → installation/support), consistent with approved operations.
- Services: clear categories, short plain-language descriptions; no forced AI-generated bundles.
- Contact: functional enquiry/callback form connected to the same D1 lead workflow.
- Customer login: visible but secondary, clearly for existing/converted customers.
Remove/hide the always-on public AI chat and overlapping AI entry points from the main customer journey. Internal AI/admin tools may remain in the internal portal and must not leak operational detail to public visitors.

## Current implementation findings to address

The current app includes:
- `src/App.tsx` renders a long homepage with `EmbeddedAIWidget`, several package/marketing sections, a persistent `AIEcosystemChat`, and separate AI recommendation routes.
- `src/components/EmbeddedAIWidget.tsx` contains hard-coded default selections and local, budget-driven recommendation logic with product suggestions. Remove unsafe assumptions and replace with the single guided flow.
- `src/components/AIRecommendationPortal.tsx` exposes many fields/tiers and calls `POST /api/recommend`.
- `functions/api/[[path]].ts` currently maps `needs.join(' ')` into `HynovaAdvisorEngine.generateThreeTierRecommendation`; inspect this engine and make the requested-category boundary enforceable server-side.
- `src/components/ContactModal.tsx` currently shows a success state locally without persisting a lead.
- `src/components/ContactView.tsx` also contains a callback/contact form; connect it to the same durable enquiry flow or consolidate it.
- Existing Firebase auth and Google sign-in components are present. Inspect before extending them.
- Existing Operations Portal and D1 tenant-record patterns should be reused where appropriate.

## Delivery plan

1. Inspect the original HYNOVA operating prompt, current data model, D1 migrations, lead/CRM flows, Firebase auth, catalog/pricing engine, email configuration, and all customer-facing entry points. Document current behavior and gaps.
2. Propose the final journey and lead/customer conversion trigger in a short design note. If the authoritative operations prompt cannot be found or conversion semantics are ambiguous, stop and ask for clarification before changing lifecycle behavior.
3. Implement the sequential public flow and remove competing customer-facing AI interactions.
4. Enforce strict request-bounded recommendation behavior on the server and add regression tests.
5. Implement durable D1 enquiry persistence, internal portal visibility/follow-up, and business-email notification (or a clearly documented provider setup if no sender is configured).
6. Implement WhatsApp summary handoff.
7. Implement customer invitation/account claim only at the approved customer-conversion stage, preserving Firebase email/password and Google authentication.
8. Run all existing checks plus new recommendation, lead, authorization, and build tests. Verify existing payment flows are unchanged.

## Acceptance criteria

- A first-time visitor can reach and submit an enquiry without login.
- The discovery flow asks one small question/action at a time and works well on a low-cost mobile device.
- No unrelated recommendations or invented quantities/specifications appear in the tested scenarios.
- The submitted enquiry is durably stored in D1 and visible to authorized operations staff.
- A business email notification is delivered in an end-to-end test, or the exact missing provider configuration is documented and clearly marked as a release blocker.
- WhatsApp opens with an accurate summary of the customer's submitted information and reference.
- Survey request status is truthful; no fake booking confirmation.
- Customer account creation is invitation/conversion-based, supports Firebase email/password and Google sign-in, and is linked to the existing customer record.
- Existing admin/staff portals, D1 data, tenant isolation, authentication, invoice/payment behavior, and test-mode boundaries remain intact.
- All CI checks pass. Provide screenshots or a concise preview walkthrough of mobile and desktop.
- No production deployment or merge is performed by Codex. Return a PR for review.

## Final report required from Codex

Report changed files, user journey before/after, exact recommendation constraints implemented, tests added and results, D1 migration impact (if any), email provider/config requirements, auth/customer conversion behavior, screenshots, known limitations, and explicit confirmation that no production deployment, live Paystack change, DNS change, or unrelated Cloudflare setting was touched.
