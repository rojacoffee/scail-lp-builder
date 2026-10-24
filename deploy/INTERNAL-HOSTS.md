# Internal Scail host policy

`lp.scail.id` is the internal LP Builder. `brand.scail.id` is the internal Metscail desk. Neither hostname is a public product or client landing page. All responses through their public origin route receive `X-Robots-Tag: noindex, nofollow`, including redirects, authentication failures, static assets, and application errors.

## Production routing

Cloudflare Tunnel sends these two exact hosts to Caddy's loopback listeners:

```yaml
- hostname: brand.scail.id
  service: http://127.0.0.1:4506
- hostname: lp.scail.id
  service: http://127.0.0.1:4505
```

Caddy forwards LP Builder to `[::1]:4005` and Metscail to `127.0.0.1:4006`. These entries must precede the existing `*.scail.id` route. The wildcard and custom-domain fallback continue to reach LP Builder directly; public client pages retain their own per-page indexing settings and canonical URLs.

The versioned policy is `deploy/internal-hosts.caddy`. Production copy: `/etc/caddy/internal-hosts.caddy`, imported by `/etc/caddy/Caddyfile`. Caddy is now a runtime dependency for the two internal hosts; keep its system service enabled. The application services and build artifacts are unchanged.

## Header behavior

- Set `X-Robots-Tag: noindex, nofollow` at response-write time, including errors.
- Set `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- Append enforced CSP `frame-ancestors 'none'` and set `X-Frame-Options: DENY` on internal app responses.
- For LP `/preview/*`, append `frame-ancestors 'self'` and set `SAMEORIGIN`. Existing preview CSP, including `script-src 'none'`, remains intact. This preserves same-origin heatmap embedding.
- Preserve upstream CSP and CSP report-only headers. This is framing protection, not a claim that all script/resource restrictions are enforced. LP's broader CSP remains report-only.
- Preserve Host, cookies, Cloudflare client-IP headers, and trusted loopback forwarded protocol. Remove Server and X-Powered-By disclosure.

Cloudflare already enforces HTTP-to-HTTPS redirects and HSTS (`max-age=15552000; includeSubDomains`); those zone settings were not changed. The redirect into `/login` after HTTPS can remain a temporary authentication redirect.

## Indexing and canonical policy

Both internal `/sitemap.xml` endpoints return 404. The public Scail sitemap contains neither hostname nor preview URLs. No incorrect canonical to the public root or login was found; no canonical is necessary for these internal pages.

Do not introduce `robots.txt: Disallow: /` as a substitute for noindex: crawlers need to fetch responses to see the header. Existing internal robots.txt endpoints return 404. Noindex is a request to compliant search crawlers, not authentication or a guarantee against arbitrary scrapers. Private content still requires application authorization. Previously indexed URLs may remain until recrawled.

## Deployment and rollback

1. Back up `/etc/caddy/Caddyfile` and `/home/adam/.cloudflared/config.yml`.
2. Install the policy as `/etc/caddy/internal-hosts.caddy`, mode 644, and import it from the existing Caddyfile.
3. Validate the complete Caddy configuration, then reload Caddy. Test both loopback listeners with the original Host and forwarded HTTPS headers before changing the tunnel.
4. Change only the two exact-host ingress targets above. Validate cloudflared ingress, restart `scail-tunnel.service`, and verify public responses. Purge Cloudflare cache only for these two hosts so cached assets also receive the new policy.
5. To roll back, restore the two tunnel targets to `http://localhost:4006` and `http://localhost:4005` respectively, validate, and restart the tunnel. Then remove the policy import and reload validated Caddy configuration. Preserve unrelated configuration edits.

## Verification on 24 October 2026

- Twenty route/header checks passed against the candidate proxy, installed loopback listeners, and public hostnames.
- Separate fixture checks passed for 200, preview CSP preservation, upstream 500, and proxy-generated 502, including forwarded Host/protocol/client IP/cookies.
- Both login pages rendered in Chromium with password inputs and no uncaught JavaScript errors. No credentials were submitted. Authenticated editor workflows were not exercised in this check.
- HTTP redirects preserve paths and queries. Public apex and a wildcard client-host request did not receive the internal noindex header. Public sitemap exclusions and cached JS asset headers were verified.
- Tunnel restart to successful public verification: 3.13 seconds. Application processes were not restarted.

Evidence and configuration backups: `/home/adam/security-audits/2026-10-24/internal-hosts/`. Cloudflare-generated challenge/error responses that never reach the origin are outside this proxy policy.

References: [Google robots directives](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag), [Caddy response headers](https://caddyserver.com/docs/caddyfile/directives/header), [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).
