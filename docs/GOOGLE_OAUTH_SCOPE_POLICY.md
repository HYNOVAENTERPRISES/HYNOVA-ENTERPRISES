# Google OAuth scope policy

HYNOVA uses Google sign-in only to establish Firebase identity. The provider in
`src/services/authService.ts` does not add API scopes. Its OAuth request is
limited to Google's identity scopes: `openid`, `email`, and `profile`.

The current operational data sync goes through HYNOVA's authenticated API and
Cloudflare D1. The Sheets service's sync path calls
`/api/sheets/worksheets`; it does not use the Google Sheets REST API or require
Drive/Sheets OAuth scopes. A Google Sheets API base URL constant remains in the
legacy service, but this code does not make requests to that URL.

## Future Sheets sync

If Google Sheets sync is implemented, request only the specific minimum scope
needed when the user invokes that feature. Do not request Drive or Sheets scopes
during sign-in. Keep the feature disabled behind a feature flag until incremental
authorization and the sync behavior are implemented and reviewed.

## OAuth consent screen configuration

The Google Cloud OAuth consent screen's configured scopes are a console-side
setting and cannot be determined from this repository. Review the OAuth consent
screen in Google Cloud Console separately and remove any Drive or Sheets scopes
listed there if they are no longer needed.
