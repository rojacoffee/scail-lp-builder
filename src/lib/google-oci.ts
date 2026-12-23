import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";

// Google Ads offline conversion import for Order WA: Google fetches a CSV of
// paid orders whose WhatsApp click carried a gclid (Goals > Conversions >
// Uploads > Schedules, source HTTPS, username + password).

/** Google ignores click ids older than 90 days; leave a day of slack. */
const MAX_CLICK_AGE_MS = 89 * 24 * 3600_000;
export const OCI_USERNAME = "scail";

export const ociUrl = (brandSlug: string) => `https://${process.env.APP_HOST || "lp.scail.id"}/api/oci/${brandSlug}`;
export const newOciPassword = () => randomBytes(18).toString("base64url");

export function ociAuthOk(header: string | null, passEnc: string | null): boolean {
  if (!header?.startsWith("Basic ") || !passEnc) return false;
  const pass = decryptSecret(passEnc);
  if (!pass) return false;
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const want = Buffer.from(`${OCI_USERNAME}:${pass}`);
  const got = Buffer.from(decoded);
  return got.length === want.length && timingSafeEqual(got, want);
}

const pad = (n: number) => String(n).padStart(2, "0");
/** yyyy-MM-dd HH:mm:ss+0700 in WIB, a format Google accepts per row. */
function wibTime(d: Date): string {
  const w = new Date(d.getTime() + 7 * 3600_000);
  return `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())} ${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}:${pad(w.getUTCSeconds())}+0700`;
}

function cell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export async function buildOciCsv(brandId: string, conversionName: string): Promise<{ csv: string; rows: number }> {
  const orders = await prisma.waOrder.findMany({
    where: { brandId, status: "PAID", click: { gclid: { not: null }, createdAt: { gte: new Date(Date.now() - MAX_CLICK_AGE_MS) } } },
    orderBy: { paidAt: "asc" },
    take: 50000,
    select: { id: true, value: true, paidAt: true, click: { select: { gclid: true, createdAt: true } } },
  });
  const lines = [
    "Parameters:TimeZone=+0700",
    "Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency,Order ID",
  ];
  const now = Date.now();
  for (const o of orders) {
    const click = o.click!;
    // A conversion before its click is rejected; a paid time typed earlier than the click moves to just after it.
    const at = Math.min(now, Math.max(o.paidAt.getTime(), click.createdAt.getTime() + 60_000));
    lines.push([click.gclid!, conversionName, wibTime(new Date(at)), String(o.value), "IDR", `wo_${o.id}`].map(cell).join(","));
  }
  return { csv: lines.join("\r\n") + "\r\n", rows: orders.length };
}

/** Paid orders in the last 30 days: how many can go to Google, and how many only have an iOS id. */
export async function ociStats(brandId: string): Promise<{ gclid: number; iosOnly: number; noId: number }> {
  const since = new Date(Date.now() - 30 * 24 * 3600_000);
  const base = { brandId, status: "PAID" as const, paidAt: { gte: since } };
  const [gclid, iosOnly, total] = await Promise.all([
    prisma.waOrder.count({ where: { ...base, click: { gclid: { not: null } } } }),
    prisma.waOrder.count({ where: { ...base, click: { gclid: null, OR: [{ gbraid: { not: null } }, { wbraid: { not: null } }] } } }),
    prisma.waOrder.count({ where: base }),
  ]);
  return { gclid, iosOnly, noId: total - gclid - iosOnly };
}
