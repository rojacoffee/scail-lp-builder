import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { LEAD_STATUS_LABEL, type LeadStatusValue } from "@/lib/lead-status";

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas (CSV injection).
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(_req: Request, ctx: RouteContext<"/api/brands/[brandId]/leads/export">) {
  const { brandId } = await ctx.params;
  const user = await getUserForBrand(brandId);
  if (!user) return new Response("Tidak diizinkan", { status: 403 });
  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: brandId } });

  const leads = await prisma.lead.findMany({
    where: { brandId, status: { not: "SPAM" } },
    orderBy: { createdAt: "desc" },
    include: { page: { select: { title: true, slug: true } } },
    take: 20000,
  });
  const fieldKeys: string[] = [];
  const labels: Record<string, string> = {};
  for (const l of leads) {
    const f = l.fields as { values?: Record<string, string>; labels?: Record<string, string> };
    for (const k of Object.keys(f.values ?? {})) {
      if (!fieldKeys.includes(k)) fieldKeys.push(k);
      labels[k] ??= f.labels?.[k] ?? k;
    }
  }
  const attrKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "referrer"];
  const header = ["Waktu (WIB)", "Status", "Halaman", ...fieldKeys.map((k) => labels[k]), ...attrKeys];
  const rows = leads.map((l) => {
    const f = l.fields as { values?: Record<string, string> };
    const a = l.attribution as Record<string, string>;
    return [
      l.createdAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }),
      LEAD_STATUS_LABEL[l.status as LeadStatusValue] ?? l.status,
      l.page ? `${l.page.title} (/${l.page.slug})` : "",
      ...fieldKeys.map((k) => f.values?.[k] ?? ""),
      ...attrKeys.map((k) => a?.[k] ?? ""),
    ];
  });
  const csv = "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  await writeAuditLog({ userId: user.id, brandId, action: "lead.export", meta: { count: leads.length, format: "csv" } });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="lead-${brand.slug}-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
