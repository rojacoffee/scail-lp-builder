import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { pageDailyExport, readAnalyticsFilters } from "@/lib/analytics/queries";

export async function GET(req: Request, ctx: RouteContext<"/api/pages/[pageId]/analytics/export">) {
  const { pageId } = await ctx.params;
  const page = await prisma.page.findUnique({ where: { id: pageId }, include: { brand: true } });
  if (!page) return new Response("Tidak ditemukan", { status: 404 });
  const user = await getUserForBrand(page.brandId);
  if (!user) return new Response("Tidak diizinkan", { status: 403 });

  const f = readAnalyticsFilters(Object.fromEntries(new URL(req.url).searchParams));
  const rows = await pageDailyExport(page.id, f);
  const header = ["Tanggal", "Pengunjung", "Page view", "Klik CTA", "Pengunjung klik CTA", "Lead", "Rage click", "Dead click"];
  const lines = [header.join(","), ...rows.map((r) => [r.day, r.visitors, r.pageviews, r.cta_clicks, r.cta_visitors, r.leads, r.rage, r.dead].map(String).join(","))];
  await writeAuditLog({ userId: user.id, brandId: page.brandId, action: "analytics.export", targetType: "page", targetId: page.id, meta: { from: f.from, to: f.to } });
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="analytics-${page.brand.slug}-${page.slug}-${f.from}_${f.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
