# DNS cutover plan (documentation only)

**No DNS record has been changed.** Use this plan only after the production Pages deployment is verified and the domain owner approves cutover. Confirm the Pages-assigned hostname in the Cloudflare Pages dashboard before editing DNS; the expected project hostname is `hynova-enterprises.pages.dev`.

## Web records to change

| Name | Current record | Desired Pages record |
| --- | --- | --- |
| Apex `@` | A `185.199.108.153` | CNAME/Cloudflare apex flattening to `hynova-enterprises.pages.dev` (proxied, after confirming this is the Pages hostname) |
| Apex `@` | A `185.199.109.153` | Same apex Pages target above |
| Apex `@` | A `185.199.110.153` | Same apex Pages target above |
| Apex `@` | A `185.199.111.153` | Same apex Pages target above |
| `www` | CNAME `hynovaenterprises.github.io` | CNAME `hynova-enterprises.pages.dev` (proxied, after confirming the Pages hostname) |

Cloudflare may represent the apex Pages route using its CNAME flattening feature. That applies to the web apex target only. Do not flatten or proxy any protected email/OTP records below.

## Records to preserve exactly

Keep the existing type, name, content/target, and relevant DNS settings for each record. Capture their current values before an approved cutover, then compare after it.

- MX `@` → `smtp.google.com`
- TXT `@` containing the existing SPF policy
- TXT `google._domainkey` containing the existing DKIM key
- TXT `_dmarc` containing the existing DMARC policy
- CNAME `send` with its existing target
- CNAME `rsend` with its existing target

**Do not flatten, delete, proxy, rename, or repoint these six mail records. Flattening or deleting them breaks email and OTP delivery.** Their exact TXT/CNAME contents were not supplied in the GitHub-only context; preserve the live values byte-for-byte rather than inventing replacements.

## Verification commands

Run after the approved cutover. For the Pages host, first verify the expected target itself resolves:

```sh
dig +short hynova-enterprises.pages.dev A
dig +short hynova-enterprises.pages.dev AAAA
dig +noall +answer hynovaenterprises.com A
dig +noall +answer hynovaenterprises.com AAAA
dig +noall +answer www.hynovaenterprises.com CNAME
dig +noall +answer www.hynovaenterprises.com A
curl -I https://hynovaenterprises.com/
curl -I https://www.hynovaenterprises.com/
```

If the web records are proxied, public DNS will show Cloudflare edge answers rather than the Pages origin target. Confirm the origin target in the Cloudflare DNS record view, and confirm both HTTPS URLs serve the production site.

Record the mail answers before cutover and verify they are unchanged afterward:

```sh
dig +noall +answer hynovaenterprises.com MX
dig +noall +answer hynovaenterprises.com TXT
dig +noall +answer google._domainkey.hynovaenterprises.com TXT
dig +noall +answer _dmarc.hynovaenterprises.com TXT
dig +noall +answer send.hynovaenterprises.com CNAME
dig +noall +answer rsend.hynovaenterprises.com CNAME
```

Compare each answer with the pre-cutover snapshot. The MX answer must remain `smtp.google.com`; the SPF, DKIM, DMARC, `send`, and `rsend` values must remain unchanged.

## Rollback

If web traffic fails, restore the previous GitHub Pages records:

- Apex A `@` → `185.199.108.153`
- Apex A `@` → `185.199.109.153`
- Apex A `@` → `185.199.110.153`
- Apex A `@` → `185.199.111.153`
- `www` CNAME → `hynovaenterprises.github.io`

Restore only these web records. Leave all six protected mail records untouched.
