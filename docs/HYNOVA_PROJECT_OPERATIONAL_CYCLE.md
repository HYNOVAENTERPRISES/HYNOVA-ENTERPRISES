# HYNOVA Project Operational Cycle

## Scope
This milestone adds the Preview-first D1 data foundation for the operational lifecycle after a customer accepts a quotation. It extends the existing `project_workflows`, `project_quote_versions`, supplier and BOM model. It does not replace the quotation workflow and does not create a second calculator.

## Required control sequence
1. Customer acceptance and verified customer deposit are recorded independently.
2. A procurement request is created against the exact accepted quotation version and BOM.
3. Technical, commercial and funding approvals are recorded separately. All three must be approved before a purchase order may be authorised. A deposit is evidence for the funding decision only; it does not create or satisfy technical/commercial approvals.
4. Purchase orders are linked to approved suppliers and the procurement request.
5. Goods are received against PO lines; received, accepted and rejected quantities are separately recorded. Specification mismatch cannot be accepted.
6. Dispatch is recorded as direct-to-site, technician collection or consolidation then dispatch.
7. Material movements record receipt, dispatch, technician handover, consumption, return, write-off or adjustment.
8. Additional technician material requests remain pending until separately approved.
9. Reconciliation records actual material, labour, logistics and other costs, verified customer payments, supplier obligations and final contribution.

## Data and safety rules
- Supplier acquisition costs are not inferred from published customer prices.
- Procurement is not authorised merely because a customer deposit has been verified.
- Procurement approval and supplier payment verification are separate controls.
- All rows are organization-scoped and linked to existing workflow/quote version records.
- The material movement table is an append-only event ledger by application policy; corrections should be compensating movements, not destructive edits.
- Technician-facing APIs must return only assigned project instructions, allocated materials, quantities, and fulfilment actions. Never return purchase prices, supplier unit costs, PO totals, margins, contribution, deposits, supplier obligations, or reconciliation data.
- Internal financial reads must be enforced server-side for OWNER, ADMIN, EXECUTIVE and FINANCE roles. Hiding fields in a React component is not authorization.
- No automated agent may approve procurement, purchase orders, supplier payments, or reconciliations.

## Migration
`0016_project_procurement_lifecycle.sql` is additive. Apply only to the Preview D1 database after confirming the relational quotation foundation (0015) is present. Do not apply to Production without separate explicit authorization.

## Application/API work still required after schema rollout
The migration deliberately creates the relational records only. The next implementation slice must add authenticated API handlers and transactional guards for request creation, three-way approval, PO approval/issue, receipt inspection, dispatch/handover, technician material requests and reconciliation. Each handler must derive organization and user identity from the authenticated session, never from request JSON. Do not treat a successful schema migration as feature completion.
