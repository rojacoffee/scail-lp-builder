import "server-only";
import { resolveCname, resolveNs, resolveTxt } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { parse } from "tldts";
import { prisma } from "@/lib/prisma";
import { cf, cloudflareConfigured, deleteZoneRule, setZoneSetting, upsertCacheRule, upsertZoneRule } from "@/lib/cloudflare";

// Custom domains by NS delegation (PRD §4.8, merchant.id style): the brand's
// registrable domain becomes a Cloudflare zone in Scail's account, the brand
// switches its nameservers, and we point the chosen hostname (apex or any
// subdomain) at the tunnel. Universal SSL covers the zone automatically.

export const TUNNEL_TARGET = `${process.env.CLOUDFLARE_TUNNEL_ID ?? "f215548a-3480-461e-8a29-a8a171f47de4"}.cfargotunnel.com`;
const MAX_DOMAINS_PER_BRAND = 5;

export type ZoneRecord = { id: string; type: string; name: string; content: string; proxied: boolean; priority?: number };

export function normalizeHostname(input: string, opts: { allowWww?: boolean } = {}): { hostname: string; zoneName: string } | { error: string } {
  let raw = input.trim().toLowerCase();
  if (!raw) return { error: "Domain wajib diisi." };
  if (!/^[a-z]+:\/\//.test(raw)) raw = `https://${raw}`;
  let host: string;
  try {
    host = new URL(raw).hostname.replace(/\.$/, "");
  } catch {
    return { error: "Format domain tidak valid." };
  }
  const p = parse(host);
  if (p.isIp || !p.domain || !p.isIcann || !p.publicSuffix) return { error: "Domain tidak valid. Contoh: nierastudio.id atau lp.nierastudio.id" };
  const root = (process.env.ROOT_DOMAIN ?? "scail.id").toLowerCase();
  if (p.domain === root) return { error: `Subdomain ${root} sudah otomatis tersedia, tidak perlu ditambahkan.` };
  if (host.length > 200) return { error: "Domain terlalu panjang." };
  // Nameserver mode: www follows the apex automatically (edge rule, plus the
  // fallback in the site-render route). CNAME mode may register www.<domain>
  // itself, since the apex usually stays with the brand's old site.
  if (host.startsWith("www.") && !opts.allowWww) return { error: `Tambahkan ${host.slice(4)} saja. Versi www otomatis diarahkan ke sana.` };
  return { hostname: host, zoneName: p.domain };
}

type CfZone = { id: string; name: string; status: string; name_servers?: string[]; original_name_servers?: string[] | null };

const STALE_PENDING_MS = 72 * 60 * 60 * 1000;

/** Release a zone that another brand registered but never activated (anti-squatting). */
// Fails closed: anything short of a definite "never went live" keeps the owner.
async function releaseIfStale(owner: { zoneName: string; cfZoneId: string; brandId: string; createdAt: Date }): Promise<boolean> {
  if (Date.now() - owner.createdAt.getTime() < STALE_PENDING_MS) return false;
  if (await prisma.domain.count({ where: { cfZoneId: owner.cfZoneId, OR: [{ status: "ACTIVE" }, { activatedAt: { not: null } }] } })) return false;

  let z: Awaited<ReturnType<typeof cf<CfZone>>>;
  try {
    z = await cf<CfZone>(`/zones/${owner.cfZoneId}`);
  } catch {
    return false;
  }
  const gone = z.status === 404;
  const pending = z.ok && z.result.status !== "active";
  if (!gone && !pending) return false;
  if (pending) {
    const del = await cf(`/zones/${owner.cfZoneId}`, { method: "DELETE" }).catch(() => null);
    if (!del?.ok && del?.status !== 404) return false;
  }
  return prisma.$transaction(async (tx) => {
    // Re-check inside the transaction: same owner, still stale, still never active.
    const current = await tx.zoneOwner.findUnique({ where: { zoneName: owner.zoneName } });
    if (!current || current.brandId !== owner.brandId || current.cfZoneId !== owner.cfZoneId) return false;
    if (await tx.domain.count({ where: { cfZoneId: owner.cfZoneId, OR: [{ status: "ACTIVE" }, { activatedAt: { not: null } }] } })) return false;
    await tx.domain.deleteMany({ where: { cfZoneId: owner.cfZoneId } });
    await tx.zoneOwner.delete({ where: { zoneName: owner.zoneName } });
    return true;
  });
}

export async function addDomain(brandId: string, input: string, homePageId: string | null, opts: { isSuperAdmin: boolean }) {
  if (!cloudflareConfigured()) return { error: "Integrasi Cloudflare belum dikonfigurasi." };
  const n = normalizeHostname(input);
  if ("error" in n) return n;

  if (await prisma.domain.findUnique({ where: { hostname: n.hostname } })) return { error: "Domain ini sudah terdaftar." };
  const count = await prisma.domain.count({ where: { brandId, status: { not: "REMOVED" } } });
  if (count >= MAX_DOMAINS_PER_BRAND) return { error: `Maksimal ${MAX_DOMAINS_PER_BRAND} domain per brand. Lepas domain yang tidak dipakai dulu.` };

  // Zone ownership is permanent per brand: an active zone is never handed to another brand.
  let owner = await prisma.zoneOwner.findUnique({ where: { zoneName: n.zoneName } });
  if (owner && owner.brandId !== brandId) {
    if (!(await releaseIfStale(owner))) return { error: "Domain ini sudah dipakai brand lain. Hubungi admin Scail kalau ini domain milikmu." };
    owner = null;
  }

  let zone: CfZone | null = null;
  if (owner) {
    const r = await cf<CfZone>(`/zones/${owner.cfZoneId}`);
    if (r.ok) zone = r.result;
  }
  if (!zone) {
    const created = await cf<CfZone>("/zones", {
      method: "POST",
      body: JSON.stringify({ name: n.zoneName, account: { id: process.env.CLOUDFLARE_ACCOUNT_ID }, type: "full", jump_start: true }),
    });
    if (created.ok) {
      zone = created.result;
    } else {
      const msg = created.errors.map((e) => e.message).join("; ");
      if (!/already exists/i.test(msg)) return { error: `Cloudflare menolak domain: ${msg || "alasan tidak diketahui"}` };
      // The zone exists but nobody here owns it (added by hand, or in another account).
      // Only a Super Admin may attach such a zone to a brand.
      const found = await cf<CfZone[]>(`/zones?name=${encodeURIComponent(n.zoneName)}&account.id=${process.env.CLOUDFLARE_ACCOUNT_ID}`);
      if (!(found.ok && found.result[0])) return { error: "Domain ini sudah terdaftar di akun Cloudflare lain. Hapus dulu dari akun tersebut, lalu coba lagi." };
      if (!opts.isSuperAdmin) return { error: "Domain ini sudah ada di Cloudflare Scail. Minta admin Scail untuk menghubungkannya." };
      if (await prisma.zoneOwner.findUnique({ where: { cfZoneId: found.result[0].id } })) return { error: "Zone ini sudah dimiliki brand lain." };
      zone = found.result[0];
    }
    owner = await prisma.zoneOwner.upsert({
      where: { zoneName: n.zoneName },
      create: { zoneName: n.zoneName, cfZoneId: zone.id, brandId },
      update: { cfZoneId: zone.id, brandId },
    });
  }

  const domain = await prisma.domain.create({
    data: {
      brandId,
      hostname: n.hostname,
      zoneName: n.zoneName,
      cfZoneId: zone.id,
      nameServers: zone.name_servers ?? [],
      status: "AWAITING_REVIEW",
      homePageId,
    },
  });
  return { domain };
}

export async function listZoneRecords(zoneId: string): Promise<ZoneRecord[]> {
  const r = await cf<ZoneRecord[]>(`/zones/${zoneId}/dns_records?per_page=500`);
  return r.ok ? r.result.map(({ id, type, name, content, proxied, priority }) => ({ id, type, name, content, proxied, priority })) : [];
}

/** Names pointed at the tunnel: the hostname, plus www when the hostname is the apex (proxy.ts redirects it). */
function tunnelNames(domain: { hostname: string; zoneName: string }): string[] {
  return domain.hostname === domain.zoneName ? [domain.hostname, `www.${domain.hostname}`] : [domain.hostname];
}

/** Point the hostname at the tunnel, replacing any A/AAAA/CNAME on that exact name. */
export async function confirmDomain(domainId: string) {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain?.cfZoneId) return { error: "Domain tidak ditemukan." };
  const records = await listZoneRecords(domain.cfZoneId);
  for (const name of tunnelNames(domain)) {
    for (const rec of records) {
      if (rec.name === name && ["A", "AAAA", "CNAME"].includes(rec.type) && rec.content !== TUNNEL_TARGET) {
        const del = await cf(`/zones/${domain.cfZoneId}/dns_records/${rec.id}`, { method: "DELETE" });
        if (!del.ok) return { error: `Gagal menghapus record lama ${rec.type} ${rec.name}.` };
      }
    }
    if (!records.some((r) => r.name === name && r.type === "CNAME" && r.content === TUNNEL_TARGET)) {
      const add = await cf(`/zones/${domain.cfZoneId}/dns_records`, {
        method: "POST",
        body: JSON.stringify({ type: "CNAME", name, content: TUNNEL_TARGET, proxied: true, comment: "Scail LP Builder" }),
      });
      if (!add.ok) return { error: `Gagal membuat record: ${add.errors.map((e) => e.message).join("; ")}` };
    }
  }
  await syncZoneCacheRule(domain.cfZoneId);
  await syncZoneEdge(domain);
  await prisma.domain.update({ where: { id: domainId }, data: { status: "PENDING_NS", lastError: null } });
  return checkDomain(domainId);
}

const wwwRuleName = (apex: string) => `Scail LP Builder: www.${apex} to ${apex}`;

/**
 * Do the https and www redirects at the edge. proxy.ts does the same at the
 * origin, so a zone where these calls fail still behaves.
 */
export async function syncZoneEdge(domain: { hostname: string; zoneName: string; cfZoneId: string | null }) {
  if (!domain.cfZoneId) return;
  await setZoneSetting(domain.cfZoneId, "always_use_https", "on");
  if (domain.hostname !== domain.zoneName) return;
  await upsertZoneRule(domain.cfZoneId, "http_request_dynamic_redirect", {
    description: wwwRuleName(domain.hostname),
    expression: `(http.host eq ${JSON.stringify(`www.${domain.hostname}`)})`,
    action: "redirect",
    action_parameters: {
      from_value: { status_code: 301, target_url: { expression: `concat("https://${domain.hostname}", http.request.uri.path)` }, preserve_query_string: true },
    },
    enabled: true,
  });
}

/** Edge-cache the brand's hostnames in this zone; purge happens on publish. */
export async function syncZoneCacheRule(zoneId: string) {
  const hosts = (await prisma.domain.findMany({ where: { cfZoneId: zoneId, status: { not: "REMOVED" } }, select: { hostname: true } })).map((d) => d.hostname);
  if (hosts.length === 0) return;
  const set = hosts.map((h) => JSON.stringify(h)).join(" ");
  await upsertCacheRule(zoneId, {
    description: "Scail LP Builder: cache landing pages (purged on publish)",
    expression: `(http.host in {${set}} and http.request.method eq "GET" and not starts_with(http.request.uri.path, "/lpb-lead"))`,
    action: "set_cache_settings",
    action_parameters: { cache: true, edge_ttl: { mode: "respect_origin" }, browser_ttl: { mode: "respect_origin" } },
    enabled: true,
  });
}

export async function checkDomain(domainId: string) {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain?.cfZoneId) return { error: "Domain tidak ditemukan." };
  const r = await cf<CfZone>(`/zones/${domain.cfZoneId}`);
  let currentNs: string[] = [];
  try {
    currentNs = (await resolveNs(domain.zoneName)).map((s) => s.toLowerCase()).sort();
  } catch {
    // NXDOMAIN or resolver hiccup: keep empty.
  }
  if (!r.ok) {
    await prisma.domain.update({ where: { id: domainId }, data: { lastCheckedAt: new Date(), currentNs, lastError: "Tidak bisa membaca status dari Cloudflare." } });
    return { error: "Tidak bisa membaca status dari Cloudflare." };
  }
  const zone = r.result;
  if (zone.status !== "active" && domain.status === "PENDING_NS") {
    // Ask Cloudflare to re-check NS now instead of waiting for its own schedule (rate limited on their side).
    await cf(`/zones/${domain.cfZoneId}/activation_check`, { method: "PUT" }).catch(() => null);
  }
  const active = zone.status === "active" && domain.status !== "AWAITING_REVIEW";
  const updated = await prisma.domain.update({
    where: { id: domainId },
    data: {
      nameServers: zone.name_servers ?? domain.nameServers,
      currentNs,
      lastCheckedAt: new Date(),
      lastError: null,
      ...(active && domain.status !== "ACTIVE" ? { status: "ACTIVE", activatedAt: new Date() } : {}),
    },
  });
  if (active) invalidateHostCache();
  return { domain: updated };
}

export async function removeDomain(domainId: string) {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain) return { error: "Domain tidak ditemukan." };
  if (domain.cfZoneId) {
    const records = await listZoneRecords(domain.cfZoneId);
    const names = tunnelNames(domain);
    for (const rec of records.filter((x) => names.includes(x.name) && x.content === TUNNEL_TARGET)) {
      await cf(`/zones/${domain.cfZoneId}/dns_records/${rec.id}`, { method: "DELETE" });
    }
    await deleteZoneRule(domain.cfZoneId, "http_request_dynamic_redirect", wwwRuleName(domain.hostname));
  }
  await prisma.domain.delete({ where: { id: domainId } });
  invalidateHostCache();
  if (domain.cfZoneId) {
    const others = await prisma.domain.count({ where: { cfZoneId: domain.cfZoneId } });
    if (others === 0) {
      // A zone that never went live holds nobody's DNS yet, so it is safe to delete.
      // An active zone stays: the brand's nameservers still point at it (email, etc.).
      const z = await cf<CfZone>(`/zones/${domain.cfZoneId}`);
      if (z.ok && z.result.status !== "active") {
        await cf(`/zones/${domain.cfZoneId}`, { method: "DELETE" });
        await prisma.zoneOwner.deleteMany({ where: { cfZoneId: domain.cfZoneId } });
      } else {
        // Active zone keeps its owner, so no other brand can take the domain over.
        await syncZoneCacheRule(domain.cfZoneId);
      }
    } else {
      await syncZoneCacheRule(domain.cfZoneId);
    }
  }
  return { ok: true };
}

/* ---------------------------------------------------- host → brand lookup */

type HostEntry = { brandSlug: string; homePageId: string | null };
type Cached = { entry: HostEntry | null; at: number };
const g = globalThis as unknown as { __lpbHostCache?: Map<string, Cached> };
const hostCache = (g.__lpbHostCache ??= new Map());
const HOST_TTL_MS = 60_000;

/**
 * The brand's canonical custom domain: the one marked primary, else the oldest
 * active one. Pages on every other host point their canonical link here.
 */
export async function primaryDomain(brandId: string): Promise<{ hostname: string; homePageId: string | null } | null> {
  return prisma.domain.findFirst({
    where: { brandId, status: "ACTIVE" },
    orderBy: [{ isPrimary: "desc" }, { activatedAt: "asc" }, { createdAt: "asc" }],
    select: { hostname: true, homePageId: true },
  });
}

export function invalidateHostCache() {
  hostCache.clear();
}

/** Active custom domain → brand. Unknown hosts are cached too, for the same TTL. */
export async function resolveCustomHost(hostname: string): Promise<HostEntry | null> {
  const hit = hostCache.get(hostname);
  if (hit && Date.now() - hit.at < HOST_TTL_MS) return hit.entry;
  const d = await prisma.domain.findUnique({ where: { hostname }, include: { brand: { select: { slug: true, active: true } } } });
  const entry = d && d.status === "ACTIVE" && d.brand.active ? { brandSlug: d.brand.slug, homePageId: d.homePageId } : null;
  hostCache.set(hostname, { entry, at: Date.now() });
  if (hostCache.size > 2000) hostCache.delete(hostCache.keys().next().value!);
  return entry;
}

/* ------------------------------------------- CNAME mode (Cloudflare for SaaS) */

// Brand keeps its DNS where it is and adds one CNAME to SAAS_TARGET. Cloudflare
// for SaaS on zone scail.id issues the certificate and routes the hostname to
// the fallback origin (connect.scail.id → tunnel). Subdomains only: a CNAME on
// the bare domain is not allowed by most DNS providers.

export const SAAS_TARGET = process.env.SAAS_CNAME_TARGET || "connect.scail.id";

type CfCustomHostname = {
  id: string;
  hostname: string;
  status: string;
  ssl?: { status?: string; validation_records?: { txt_name?: string; txt_value?: string; http_url?: string }[] };
  ownership_verification?: { type?: string; name?: string; value?: string };
  verification_errors?: string[];
};

export type DnsInstruction = { type: string; name: string; value: string; note: string };

const verifyName = (hostname: string) => `_scail-lp.${hostname}`;
const verifyValue = (token: string) => `scail-lp-verify=${token}`;

function instructionsFor(hostname: string, token: string, h: CfCustomHostname | null): DnsInstruction[] {
  const out: DnsInstruction[] = [
    { type: "CNAME", name: hostname, value: SAAS_TARGET, note: "Wajib" },
    // Our own proof of control, unique per registration, so a CNAME left behind
    // by a previous owner is not enough for someone else to claim the hostname.
    { type: "TXT", name: verifyName(hostname), value: verifyValue(token), note: "Wajib, bukti kepemilikan" },
  ];
  // Only shown while Cloudflare cannot see the CNAME yet; the CNAME alone usually verifies both.
  if (h && h.status !== "active" && h.ownership_verification?.name && h.ownership_verification.value) {
    out.push({ type: "TXT", name: h.ownership_verification.name, value: h.ownership_verification.value, note: "Opsional, mempercepat verifikasi" });
  }
  for (const r of h?.ssl?.validation_records ?? []) {
    if (h?.ssl?.status !== "active" && r.txt_name && r.txt_value) out.push({ type: "TXT", name: r.txt_name, value: r.txt_value, note: "Opsional, untuk sertifikat SSL" });
  }
  return out;
}

export async function addSaasDomain(brandId: string, input: string, homePageId: string | null) {
  if (!cloudflareConfigured()) return { error: "Integrasi Cloudflare belum dikonfigurasi." };
  const n = normalizeHostname(input, { allowWww: true });
  if ("error" in n) return n;
  if (n.hostname === n.zoneName) {
    return { error: "Mode CNAME hanya untuk subdomain (mis. promo.nierastudio.id atau www.nierastudio.id). Untuk domain utama, pakai mode Nameserver." };
  }
  if (await prisma.domain.findUnique({ where: { hostname: n.hostname } })) return { error: "Domain ini sudah terdaftar." };
  const count = await prisma.domain.count({ where: { brandId, status: { not: "REMOVED" } } });
  if (count >= MAX_DOMAINS_PER_BRAND) return { error: `Maksimal ${MAX_DOMAINS_PER_BRAND} domain per brand. Lepas domain yang tidak dipakai dulu.` };
  const owner = await prisma.zoneOwner.findUnique({ where: { zoneName: n.zoneName } });
  if (owner && owner.brandId !== brandId) return { error: "Domain ini sudah dipakai brand lain. Hubungi admin Scail kalau ini domain milikmu." };

  const r = await cf<CfCustomHostname>(`/zones/${process.env.CLOUDFLARE_ZONE_ID}/custom_hostnames`, {
    method: "POST",
    body: JSON.stringify({ hostname: n.hostname, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } }),
  });
  if (!r.ok) {
    const msg = r.errors.map((e) => e.message).join("; ");
    if (/SSL for SaaS|not been granted/i.test(msg)) return { error: "Mode CNAME belum aktif di Cloudflare Scail. Minta admin mengaktifkan Custom Hostnames." };
    return { error: `Cloudflare menolak domain: ${msg || "alasan tidak diketahui"}` };
  }
  const verifyToken = randomBytes(16).toString("hex");
  const domain = await prisma.domain.create({
    data: {
      brandId,
      hostname: n.hostname,
      zoneName: n.zoneName,
      kind: "SAAS",
      cfHostnameId: r.result.id,
      status: "PENDING_DNS",
      homePageId,
      verifyToken,
      dnsInstructions: instructionsFor(n.hostname, verifyToken, r.result),
    },
  });
  await syncSaasCacheRule();
  return { domain };
}

export async function checkSaasDomain(domainId: string) {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain?.cfHostnameId) return { error: "Domain tidak ditemukan." };
  const r = await cf<CfCustomHostname>(`/zones/${process.env.CLOUDFLARE_ZONE_ID}/custom_hostnames/${domain.cfHostnameId}`);
  if (!r.ok) {
    await prisma.domain.update({ where: { id: domainId }, data: { lastCheckedAt: new Date(), lastError: "Tidak bisa membaca status dari Cloudflare." } });
    return { error: "Tidak bisa membaca status dari Cloudflare." };
  }
  const h = r.result;
  let txtOk = false;
  try {
    const records = (await resolveTxt(verifyName(domain.hostname))).map((parts) => parts.join(""));
    txtOk = !!domain.verifyToken && records.includes(verifyValue(domain.verifyToken));
  } catch {
    txtOk = false;
  }
  const cfActive = h.status === "active" && h.ssl?.status === "active";
  const active = cfActive && txtOk;
  const problems = [
    // Cloudflare's wording for the normal "records not added yet" state.
    ...(h.verification_errors ?? []).map((e) => (/does not CNAME to this zone/i.test(e) ? `Record CNAME ${domain.hostname} belum mengarah ke ${SAAS_TARGET}.` : e)),
    ...(cfActive && !txtOk ? [`Record TXT ${verifyName(domain.hostname)} belum terbaca.`] : []),
  ];
  const updated = await prisma.domain.update({
    where: { id: domainId },
    data: {
      lastCheckedAt: new Date(),
      dnsInstructions: instructionsFor(domain.hostname, domain.verifyToken ?? "", h),
      lastError: problems.length ? problems.join("; ").slice(0, 300) : null,
      ...(active && domain.status !== "ACTIVE" ? { status: "ACTIVE", activatedAt: new Date() } : {}),
    },
  });
  if (active) invalidateHostCache();
  return { domain: updated };
}

export async function removeSaasDomain(domainId: string) {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain) return { error: "Domain tidak ditemukan." };
  if (domain.cfHostnameId) {
    const r = await cf(`/zones/${process.env.CLOUDFLARE_ZONE_ID}/custom_hostnames/${domain.cfHostnameId}`, { method: "DELETE" });
    if (!r.ok && r.status !== 404) return { error: "Gagal melepas domain di Cloudflare. Coba lagi." };
  }
  await prisma.domain.delete({ where: { id: domainId } });
  invalidateHostCache();
  await syncSaasCacheRule();
  return { ok: true };
}

/* ------------------------------------------------ auto-check for CNAME mode */

// Once the brand's CNAME resolves, visitors reach us before anyone clicks
// "Cek status"; until the domain is ACTIVE they would see the 404 page. A light
// poll closes that gap. It only reads (Cloudflare status + one TXT lookup), the
// same as the button. Between full checks it does one local CNAME lookup, so a
// record added days later is picked up within one tick. Nameserver domains stay
// manual: Cloudflare limits zone activation checks on its own.
const MINUTE_MS = 60_000;
export const SAAS_POLL_MS = 2 * MINUTE_MS;
const SAAS_FAST_FOR_MS = 60 * MINUTE_MS;
const SAAS_SLOW_EVERY_MS = 10 * MINUTE_MS;
const SAAS_GIVE_UP_MS = 7 * 24 * 60 * MINUTE_MS;
export const SAAS_GAVE_UP_MESSAGE = "Record belum terpasang setelah 7 hari, pengecekan otomatis berhenti. Cek record di DNS, lalu klik Cek status, atau lepas dan tambah ulang.";

/** What the poll does with one pending CNAME domain right now. */
export function saasCheckDue(d: { createdAt: Date; lastCheckedAt: Date | null }, now = Date.now()): "check" | "wait" | "give-up" {
  const age = now - d.createdAt.getTime();
  if (age > SAAS_GIVE_UP_MS) return "give-up";
  if (age < SAAS_FAST_FOR_MS || !d.lastCheckedAt) return "check";
  // Small slack so a 2-minute tick never just misses the 10-minute mark.
  return now - d.lastCheckedAt.getTime() >= SAAS_SLOW_EVERY_MS - 30_000 ? "check" : "wait";
}

async function cnameInPlace(hostname: string): Promise<boolean> {
  try {
    return (await resolveCname(hostname)).some((t) => t.toLowerCase().replace(/\.$/, "") === SAAS_TARGET);
  } catch {
    return false;
  }
}

let polling = false;
export async function autoCheckSaasDomains(): Promise<void> {
  if (polling || process.env.SAAS_ENABLED !== "true" || !cloudflareConfigured()) return;
  polling = true;
  try {
    const pending = await prisma.domain.findMany({
      where: { kind: "SAAS", status: "PENDING_DNS" },
      select: { id: true, hostname: true, createdAt: true, lastCheckedAt: true, lastError: true },
    });
    for (const d of pending) {
      const due = saasCheckDue(d);
      if (due === "give-up") {
        if (d.lastError !== SAAS_GAVE_UP_MESSAGE) await prisma.domain.update({ where: { id: d.id }, data: { lastError: SAAS_GAVE_UP_MESSAGE } });
        continue;
      }
      if (due === "wait" && !(await cnameInPlace(d.hostname))) continue;
      const r = await checkSaasDomain(d.id);
      if ("domain" in r && r.domain?.status === "ACTIVE") console.log(`domain auto-check: ${d.hostname} is active`);
    }
  } finally {
    polling = false;
  }
}

/** One cache rule on scail.id covers brand subdomains and every SaaS custom hostname. */
export async function syncSaasCacheRule() {
  // Matched by description, so the live rule on scail.id is updated in place.
  await upsertCacheRule(process.env.CLOUDFLARE_ZONE_ID!, {
    description: "Scail LP Builder: cache brand landing pages (purged on publish)",
    expression:
      // brand.scail.id is Metscail (signed-in dashboard): never edge-cached.
      '(not http.host in {"scail.id" "www.scail.id" "lp.scail.id" "brand.scail.id"} and http.request.method eq "GET" and not starts_with(http.request.uri.path, "/lpb-lead"))',
    action: "set_cache_settings",
    action_parameters: { cache: true, edge_ttl: { mode: "respect_origin" }, browser_ttl: { mode: "respect_origin" } },
    enabled: true,
  });
}
