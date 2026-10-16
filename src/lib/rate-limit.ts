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

/** Like rateLimit, but one call consumes `n` units (e.g. events in a batch). */
export function rateLimitN(key: string, n: number, limit: number, windowMs: number): { ok: boolean } {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: n, resetAt: now + windowMs });
    return { ok: n <= limit };
  }
  if (bucket.count + n > limit) return { ok: false };
  bucket.count += n;
  return { ok: true };
}

// Login throttle. Only failed attempts count, so a correct password is never
// refused because of earlier typos. Three windows: per IP, per IP+username (the
// normal brute-force cap), and a high per-username ceiling for attacks spread
// over many IPs. A stranger can no longer lock an account with 5 bad guesses:
// that only blocks their own IP, and the shared ceiling needs ~50 failures.
const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_LIMITS = { ip: 20, pair: 5, user: 50 };

function loginKeys(ip: string, username: string) {
  const u = username.trim().toLowerCase();
  return { ip: `login-ip:${ip}`, pair: `login-pair:${ip}:${u}`, user: `login-user:${u}` };
}

function blockedFor(key: string, limit: number, now: number): number {
  const b = buckets.get(key);
  return b && b.resetAt > now && b.count >= limit ? b.resetAt - now : 0;
}

/** Whether a login attempt may be checked now; does not count the attempt. */
export function loginRateLimit(ip: string, username: string): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const k = loginKeys(ip, username);
  const wait = Math.max(blockedFor(k.ip, LOGIN_LIMITS.ip, now), blockedFor(k.pair, LOGIN_LIMITS.pair, now), blockedFor(k.user, LOGIN_LIMITS.user, now));
  return { ok: wait === 0, retryAfterMs: wait };
}

/** Record a failed login against all three windows. */
export function recordLoginFailure(ip: string, username: string): void {
  const k = loginKeys(ip, username);
  rateLimitN(k.ip, 1, Number.MAX_SAFE_INTEGER, LOGIN_WINDOW_MS);
  rateLimitN(k.pair, 1, Number.MAX_SAFE_INTEGER, LOGIN_WINDOW_MS);
  rateLimitN(k.user, 1, Number.MAX_SAFE_INTEGER, LOGIN_WINDOW_MS);
}

/** A successful login clears this IP's strikes for the account. */
export function clearLoginFailures(ip: string, username: string): void {
  buckets.delete(loginKeys(ip, username).pair);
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
