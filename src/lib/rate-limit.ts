// Best-effort in-memory fixed-window rate limiter for public endpoints.
// Note: process-local only (resets on restart, not shared across instances).
// Good enough for MVP spam protection; swap for Redis/Upstash when scaling.

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function rateLimit(
  key: string,
  limit = 5,
  windowMs = 60_000,
): { ok: boolean; remaining: number; retryAfterMs: number } {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfterMs: 0 };
  }

  if (bucket.count >= limit) {
    return { ok: false, remaining: 0, retryAfterMs: bucket.resetAt - now };
  }

  bucket.count += 1;
  return { ok: true, remaining: limit - bucket.count, retryAfterMs: 0 };
}

// Login throttle: cap attempts per client IP and per target username inside a
// 15-minute window. The two keys defend the two brute-force vectors (one IP
// spraying many usernames, and many IPs targeting one account) without a permanent
// account lockout, which would itself be a denial-of-service lever.
const LOGIN_WINDOW_MS = 15 * 60_000;

export function loginRateLimit(
  ip: string,
  username: string,
): { ok: boolean; retryAfterMs: number } {
  const byIp = rateLimit(`login-ip:${ip}`, 10, LOGIN_WINDOW_MS);
  if (!byIp.ok) return { ok: false, retryAfterMs: byIp.retryAfterMs };
  const byUser = rateLimit(`login-user:${username.trim().toLowerCase()}`, 5, LOGIN_WINDOW_MS);
  return { ok: byUser.ok, retryAfterMs: byUser.retryAfterMs };
}

// Public lead form: per-IP cap plus a coarse global cap. The per-IP key relies on
// X-Forwarded-For, which a client can spoof; the global cap is a backstop so header
// rotation still can't flood the endpoint. The definitive per-IP fix (trust the
// value at the known proxy-hop depth, or a platform header) lands with M6 hosting.
export function publicLeadRateLimit(
  ip: string,
): { ok: boolean; retryAfterMs: number } {
  const byIp = rateLimit(`public-leads:${ip}`, 5, 60_000);
  if (!byIp.ok) return { ok: false, retryAfterMs: byIp.retryAfterMs };
  const global = rateLimit("public-leads:global", 60, 60_000);
  return { ok: global.ok, retryAfterMs: global.retryAfterMs };
}

// Opportunistic cleanup so the map doesn't grow unbounded.
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, 5 * 60_000).unref?.();
}

// Lead forms: per-IP and per-brand buckets, so a flood against one brand cannot
// block forms on other brands. The global ceiling only guards the server itself.
export function leadFormRateLimit(ip: string, brandId: string): { ok: boolean; retryAfterMs: number } {
  const byIp = rateLimit(`lead-ip:${ip}`, 5, 60_000);
  if (!byIp.ok) return { ok: false, retryAfterMs: byIp.retryAfterMs };
  const byBrand = rateLimit(`lead-brand:${brandId}`, 60, 60_000);
  if (!byBrand.ok) return { ok: false, retryAfterMs: byBrand.retryAfterMs };
  const global = rateLimit("lead-global", 1000, 60_000);
  return { ok: global.ok, retryAfterMs: global.retryAfterMs };
}
