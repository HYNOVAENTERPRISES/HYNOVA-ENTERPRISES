# Paystack test-mode invoice checkout

This release uses Paystack hosted checkout with HYNOVA collecting the full customer payment into its own Paystack account. It does not configure transfers, split payments, refunds, or live payments.

## Preview setup

1. Apply the additive invoice/payment migration to the Preview D1 database:
   `npx wrangler d1 migrations apply hynova-enterprises-preview --env preview --remote`
2. In the Cloudflare Pages Preview environment, add the encrypted secret:
   - `PAYSTACK_SECRET_KEY`: the Paystack test secret key (`sk_test_…`).
   - If a Preview webhook signing secret (`whsec_…`) is available, add it as `PAYSTACK_WEBHOOK_SECRET`. Until then, the API accepts Paystack's deprecated `X-Paystack-Signature` HMAC-SHA512 signature using the test API secret. Keep the API secret active for this fallback; prefer the timestamped `Paystack-Signature` scheme as soon as the signing secret is available.
3. Configure the Paystack test webhook URL as `https://<preview-host>/api/payments/webhook`.
4. Sign in with a customer account, accept a quote, and ask an authorized HYNOVA OWNER, ADMIN, or FINANCE user to issue an invoice from the Accepted Quote Invoices panel. The deposit is a whole-KES amount selected by finance; the total is read from the accepted quote in D1.
5. Complete a Paystack test checkout. Confirm the D1 payment state from the authenticated invoice panel. The browser return and webhook both verify transaction status, reference, KES currency, and exact amount with Paystack before marking an attempt successful.

The API rejects any key that is not prefixed `sk_test_`. Do not add a live secret or run a live transaction for this release. Hosted checkout is used, so the browser does not need a Paystack public key.

## Endpoints and records

- `POST /api/finance/invoices`: authorized staff issue one invoice per accepted quote and set its agreed deposit.
- `GET /api/customer/invoices`: customer-owned invoices and authorized staff's organization invoices.
- `POST /api/customer/invoices/:invoiceId/payments`: start or resume one pending deposit/balance checkout.
- `POST /api/customer/payments/verify`: server-side transaction verification after checkout returns.
- `POST /api/payments/webhook`: verifies the timestamped `Paystack-Signature` with `PAYSTACK_WEBHOOK_SECRET` when configured; otherwise, in test mode, verifies the deprecated `X-Paystack-Signature` HMAC-SHA512 using `PAYSTACK_SECRET_KEY`. It then independently verifies the transaction with Paystack before recording success.

KES values are stored as whole shillings in D1 and converted to cents for Paystack. A successful deposit enables the remaining balance. A partial unique index permits only one pending payment per invoice, preventing simultaneous attempts from over-collecting. Before retrying a pending attempt, the API verifies its reference with Paystack. It releases the reservation only when Paystack returns a matching reference, KES currency, and amount with a terminal `failed` or `abandoned` status; `ongoing`, `pending`, `processing`, unavailable, or mismatched results stay reserved and can be resumed/reconciled.

## Deferred

Paystack transfers/splits/refunds and partner settlement are deferred. M-Pesa, Google Sheets synchronization, and the mock project/messages portal sections are unchanged. This release does not produce a tax invoice/receipt document or claim KRA certification.

See [Paystack's Kenya checkout quickstart](https://paystack.com/docs/v2/ke/payments/online/quickstart), [transaction API](https://paystack.com/docs/v2/api/transaction), and [webhook signature guide](https://paystack.com/docs/v2/ke/developer-tools/integration/webhooks).
