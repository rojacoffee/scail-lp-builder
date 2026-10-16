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

// Login throttle. Each attempt is reserved when it is checked (before the slow
// password hash), so parallel requests cannot slip past the limit; a successful
// login gives its reservation back. Windows: per IP, per IP+account, and a
// strict per-account cap that only applies to IPs that have never signed in to
// that account, so an attacker guessing a password cannot lock the owner out.
const LOGIN_WINDOW_MS = 15 * 60_000;
const KNOWN_IP_MS = 30 * 24 * 60 * 60_000;
const LOGIN_LIMITS = { ip: 20, pair: 5, user: 10 };

function loginKeys(ip: string, username: string) {
  const u = username.trim().toLowerCase();
  return { ip: `login-ip:${ip}`, pair: `login-pair:${ip}:${u}`, user: `login-user:${u}`, known: `login-known:${u}:${ip}` };
}

function isKnownIp(key: string, now: number): boolean {
  const b = buckets.get(key);
  return !!b && b.resetAt > now;
}

function take(key: string, limit: number, now: number): number {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return 0;
  }
  if (b.count >= limit) return b.resetAt - now;
  b.count += 1;
  return 0;
}

function giveBack(key: string) {
  const b = buckets.get(key);
  if (b && b.count > 0) b.count -= 1;
}

/** Check and reserve one login attempt. Call loginSucceeded() if the password was right. */
export function loginRateLimit(ip: string, username: string): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const k = loginKeys(ip, username);
  const known = isKnownIp(k.known, now);
  const taken: string[] = [];
  const steps: [string, number][] = [[k.ip, LOGIN_LIMITS.ip], [k.pair, LOGIN_LIMITS.pair], ...(known ? [] : ([[k.user, LOGIN_LIMITS.user]] as [string, number][]))];
  for (const [key, limit] of steps) {
    const wait = take(key, limit, now);
    if (wait) {
      for (const t of taken) giveBack(t);
      return { ok: false, retryAfterMs: wait };
    }
    taken.push(key);
  }
  return { ok: true, retryAfterMs: 0 };
}

/** A correct password returns the reservation, clears this IP's strikes, and marks the IP as known. */
export function loginSucceeded(ip: string, username: string): void {
  const k = loginKeys(ip, username);
  giveBack(k.ip);
  giveBack(k.user);
  buckets.delete(k.pair);
  buckets.set(k.known, { count: 1, resetAt: Date.now() + KNOWN_IP_MS });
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
