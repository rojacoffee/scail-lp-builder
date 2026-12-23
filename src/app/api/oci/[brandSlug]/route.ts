import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { buildOciCsv, ociAuthOk } from "@/lib/google-oci";

export const dynamic = "force-dynamic";

const deny = () => new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="oci"' } });

/** Scheduled Google Ads offline conversion import (HTTPS source, Basic auth). */
export async function GET(req: Request, ctx: RouteContext<"/api/oci/[brandSlug]">) {
  const { brandSlug } = await ctx.params;
  const ip = req.headers.get("cf-connecting-ip") || "unknown";
  if (!rateLimit(`oci:${ip}`, 30, 60_000).ok) return new Response("Too many requests", { status: 429 });
  const brand = await prisma.brand.findFirst({
    where: { slug: brandSlug.toLowerCase(), active: true },
    select: { id: true, tracking: { select: { googleOciName: true, googleOciPassEnc: true } } },
  });
  const t = brand?.tracking;
  if (!brand || !t?.googleOciName || !ociAuthOk(req.headers.get("authorization"), t.googleOciPassEnc)) return deny();
  const { csv } = await buildOciCsv(brand.id, t.googleOciName);
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": `inline; filename="google-ads-${brandSlug}.csv"` },
  });
}
