import "server-only";

// Resolve the trusted client IP for rate limiting.
//
// Production runs behind Cloudflare (Tunnel), which sets CF-Connecting-IP with the
// real client IP and strips any client-supplied copy. Because the origin is only
// reachable through the tunnel, that header can't be spoofed. We prefer it, then
// fall back to x-real-ip and X-Forwarded-For for local/dev where Cloudflare isn't
// in front. (Raw X-Forwarded-For is client-spoofable, so it is the last resort.)
export function clientIp(headers: { get(name: string): string | null }): string {
  return (
    headers.get("cf-connecting-ip") ||
    headers.get("x-real-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}
