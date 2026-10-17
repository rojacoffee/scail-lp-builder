// Content Security Policy for the dashboard host (lp.scail.id). Published brand
// pages are not covered: they run each brand's own pixels and custom code.
//
// Sent as Content-Security-Policy-Report-Only for now: the browser blocks
// nothing and reports what the policy would have blocked to /api/csp-report.
// Once the reports are clean, the same policy switches to enforcing.
export const CSP_ENFORCE = false;

export function dashboardCsp(nonce: string, dev: boolean): string {
  return [
    "default-src 'self'",
    // strict-dynamic: scripts loaded by a nonced script are trusted; host lists are ignored.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React and Puck render style attributes, so styles stay inline-allowed.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "connect-src 'self'",
    "frame-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "report-uri /api/csp-report",
  ].join("; ");
}

export const CSP_HEADER = CSP_ENFORCE ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
