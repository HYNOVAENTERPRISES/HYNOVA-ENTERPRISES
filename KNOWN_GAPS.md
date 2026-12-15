# Known gaps blocking public launch

These items are intentionally left unimplemented in this PR.

| Gap | User-visible impact |
| --- | --- |
| M-Pesa is not implemented | Customers cannot pay through M-Pesa or receive payment confirmation from the site; payment-dependent bookings cannot be completed as a live transaction. |
| Google Sheets synchronization is unfinished | Updates made in the site do not sync to operational Sheets, and staff relying on Sheets will not see complete/live records there. |
| Customer portal projects, invoices, and messages are mock data | Customers may see sample content rather than their real project, invoice, or support-message history. Do not present these views as live account data. |
| Legacy API routes are unported | Workflows handled only by the legacy backend are unavailable through the Cloudflare Pages API and may return an unported-route response. |

Resolve these gaps and verify the intended customer and staff workflows before treating the site as ready for unrestricted public launch.
