import "server-only";

// Cloudflare API helpers (zone scail.id). Token scopes: Cache Purge, DNS edit,
// SSL and Certificates edit, Cache Rules edit.

const API = "https://api.cloudflare.com/client/v4";

export function cloudflareConfigured(): boolean {
  return !!process.env.CLOUDFLARE_API_TOKEN && !!process.env.CLOUDFLARE_ZONE_ID;
}

export async function cf<T = unknown>(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; result: T; errors: { message: string }[] }> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as { success?: boolean; result?: T; errors?: { message: string }[] };
  return { ok: res.ok && !!json.success, status: res.status, result: json.result as T, errors: json.errors ?? [] };
}

type CacheRule = { description: string; expression: string; action: string; action_parameters: unknown; enabled: boolean };
type Ruleset = { id: string; rules?: (CacheRule & { id: string })[] };

/**
 * Create or update one cache rule, matched by its description, without touching
 * the zone's other cache rules (a PUT on the entrypoint would replace them all).
 */
export async function upsertCacheRule(zoneId: string, rule: CacheRule): Promise<boolean> {
  const entry = await cf<Ruleset>(`/zones/${zoneId}/rulesets/phases/http_request_cache_settings/entrypoint`);
  if (entry.status === 404) {
    // No cache rules in this zone yet: creating the entrypoint cannot drop anything.
    const r = await cf(`/zones/${zoneId}/rulesets/phases/http_request_cache_settings/entrypoint`, { method: "PUT", body: JSON.stringify({ rules: [rule] }) });
    if (!r.ok) console.error("cache rule create failed", zoneId, r.errors);
    return r.ok;
  }
  if (!entry.ok) {
    console.error("cache rule read failed", zoneId, entry.status, entry.errors);
    return false;
  }
  const existing = entry.result.rules?.find((r) => r.description === rule.description);
  const r = existing
    ? await cf(`/zones/${zoneId}/rulesets/${entry.result.id}/rules/${existing.id}`, { method: "PATCH", body: JSON.stringify(rule) })
    : await cf(`/zones/${zoneId}/rulesets/${entry.result.id}/rules`, { method: "POST", body: JSON.stringify(rule) });
  if (!r.ok) console.error("cache rule upsert failed", zoneId, r.errors);
  return r.ok;
}

/**
 * Purge everything cached for these hostnames. Purge by URL is not used for
 * pages: Cloudflare answers success but keeps the cached page (seen 2026-10-17,
 * likely the Vary header Next sends), while purge by host evicts it.
 */
export async function purgeHosts(hosts: string[], zoneId = process.env.CLOUDFLARE_ZONE_ID): Promise<void> {
  if (!cloudflareConfigured() || hosts.length === 0) return;
  for (let i = 0; i < hosts.length; i += 30) {
    const batch = hosts.slice(i, i + 30);
    const r = await cf(`/zones/${zoneId}/purge_cache`, { method: "POST", body: JSON.stringify({ hosts: batch }) }).catch(
      (e: unknown) => ({ ok: false, status: 0, errors: [{ message: String(e) }] }),
    );
    if (!r.ok) console.error("cloudflare purge failed", batch, r.errors);
  }
}

/** Purge exact URLs from the edge cache, in batches of 30 (Free plan limit per call). */
export async function purgeUrls(urls: string[], zoneId = process.env.CLOUDFLARE_ZONE_ID): Promise<void> {
  if (!cloudflareConfigured() || urls.length === 0) return;
  for (let i = 0; i < urls.length; i += 30) {
    const files = urls.slice(i, i + 30);
    const r = await cf(`/zones/${zoneId}/purge_cache`, { method: "POST", body: JSON.stringify({ files }) }).catch(
      (e: unknown) => ({ ok: false, status: 0, errors: [{ message: String(e) }] }),
    );
    if (!r.ok) console.error("cloudflare purge failed", files, r.errors);
  }
}
