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
// login gives back exactly what it reserved. Windows: per IP, per IP+account,
// and per account. Browsers holding the signed device cookie from an earlier
// sign-in have their own, looser per-account budget, so guessing a password from
// elsewhere cannot lock the owner out of their own devices.
const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_LIMITS = { ip: 20, pair: 5, user: 10, trusted: 30 };

function loginKeys(ip: string, username: string) {
  const u = username.trim().toLowerCase();
  return { ip: `login-ip:${ip}`, pair: `login-pair:${ip}:${u}`, user: `login-user:${u}`, trusted: `login-trusted:${u}` };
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

export type LoginGate = { ok: boolean; retryAfterMs: number; reserved: string[] };

/** Check and reserve one login attempt. Pass the result to loginSucceeded() if the password was right. */
export function loginRateLimit(ip: string, username: string, trustedDevice: boolean): LoginGate {
  const now = Date.now();
  const k = loginKeys(ip, username);
  const steps: [string, number][] = [
    [k.ip, LOGIN_LIMITS.ip],
    [k.pair, LOGIN_LIMITS.pair],
    trustedDevice ? [k.trusted, LOGIN_LIMITS.trusted] : [k.user, LOGIN_LIMITS.user],
  ];
  const reserved: string[] = [];
  for (const [key, limit] of steps) {
    const wait = take(key, limit, now);
    if (wait) {
      for (const r of reserved) giveBack(r);
      return { ok: false, retryAfterMs: wait, reserved: [] };
    }
    reserved.push(key);
  }
  return { ok: true, retryAfterMs: 0, reserved };
}

/** A correct password returns only what this attempt reserved and clears this IP's strikes for the account. */
export function loginSucceeded(gate: LoginGate, ip: string, username: string): void {
  for (const key of gate.reserved) giveBack(key);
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
  // Two-step forms post twice per lead, and mobile carriers share one IP among many people.
  const byIp = rateLimit(`lead-ip:${ip}`, 10, 60_000);
  if (!byIp.ok) return { ok: false, retryAfterMs: byIp.retryAfterMs };
  const byBrand = rateLimit(`lead-brand:${brandId}`, 60, 60_000);
  if (!byBrand.ok) return { ok: false, retryAfterMs: byBrand.retryAfterMs };
  const global = rateLimit("lead-global", 1000, 60_000);
  return { ok: global.ok, retryAfterMs: global.retryAfterMs };
}
