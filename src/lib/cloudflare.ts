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
