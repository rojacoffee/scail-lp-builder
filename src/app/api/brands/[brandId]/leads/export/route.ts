import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { LEAD_STATUS_LABEL, type LeadStatusValue } from "@/lib/lead-status";
import { leadWhere, readLeadFilters } from "@/lib/lead-query";

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas (CSV injection).
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: Request, ctx: RouteContext<"/api/brands/[brandId]/leads/export">) {
  const { brandId } = await ctx.params;
  const user = await getUserForBrand(brandId);
  if (!user) return new Response("Tidak diizinkan", { status: 403 });
  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: brandId } });
  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const filters = readLeadFilters(Object.fromEntries(url.searchParams));

  const leads = await prisma.lead.findMany({
    where: leadWhere(brandId, filters),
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
    return {
      at: l.createdAt,
      cells: [
        LEAD_STATUS_LABEL[l.status as LeadStatusValue] ?? l.status,
        l.page ? `${l.page.title} (/${l.page.slug})` : "",
        ...fieldKeys.map((k) => f.values?.[k] ?? ""),
        ...attrKeys.map((k) => a?.[k] ?? ""),
      ],
    };
  });

  await writeAuditLog({ userId: user.id, brandId, action: "lead.export", meta: { count: leads.length, format } });
  const date = new Date().toISOString().slice(0, 10);
  const name = `lead-${brand.slug}-${date}.${format}`;

  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Lead");
    ws.addRow(header).font = { bold: true };
    for (const r of rows) {
      // Real dates (shifted to WIB wall time) and every other cell as text, so phone numbers keep their digits.
      const wib = new Date(r.at.getTime() + 7 * 60 * 60 * 1000);
      const row = ws.addRow([wib, ...r.cells.map((c) => String(c))]);
      row.getCell(1).numFmt = "dd/mm/yyyy hh:mm";
      for (let i = 2; i <= header.length; i++) row.getCell(i).numFmt = "@";
    }
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.columns.forEach((c, i) => (c.width = i === 0 ? 18 : Math.min(40, Math.max(12, String(header[i] ?? "").length + 4))));
    const buf = await wb.xlsx.writeBuffer();
    return new Response(new Uint8Array(buf as ArrayBuffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const lines = [header, ...rows.map((r) => [r.at.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }), ...r.cells])];
  const csv = "﻿" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
