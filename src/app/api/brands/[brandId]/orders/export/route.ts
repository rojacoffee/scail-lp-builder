import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { isCalendarDate } from "@/lib/dates";

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas (CSV injection).
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const MATCH: Record<string, string> = { CODE: "Kode", TIME: "Jam klik", NONE: "Tanpa klik" };
const META: Record<string, string> = { SENT: "Terkirim", FAILED: "Gagal", SKIPPED: "Tidak dikirim", PENDING: "Menunggu" };

/** Order WA export (paid date in WIB), ?format=xlsx|csv&from=YYYY-MM-DD&to=YYYY-MM-DD. */
export async function GET(req: Request, ctx: RouteContext<"/api/brands/[brandId]/orders/export">) {
  const { brandId } = await ctx.params;
  const user = await getUserForBrand(brandId);
  if (!user) return new Response("Tidak diizinkan", { status: 403 });
  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: brandId } });
  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  const paidAt = {
    ...(isCalendarDate(from) ? { gte: new Date(`${from}T00:00:00+07:00`) } : {}),
    ...(isCalendarDate(to) ? { lte: new Date(`${to}T23:59:59.999+07:00`) } : {}),
  };
  const orders = await prisma.waOrder.findMany({
    where: { brandId, paidAt },
    orderBy: { paidAt: "desc" },
    take: 20000,
    include: { click: { select: { createdAt: true, utm: true, device: true, page: { select: { title: true } } } }, csLink: { select: { label: true } } },
  });
  const header = ["Tanggal bayar (WIB)", "Status", "Nilai (Rp)", "Produk", "Nomor WA", "Nama", "Kota", "Cocok lewat", "Klik (WIB)", "Halaman", "UTM source", "UTM campaign", "UTM content", "Perangkat", "Purchase ke Meta", "Error Meta", "Diisi oleh"];
  const rows = orders.map((o) => {
    const u = (o.click?.utm ?? {}) as Record<string, string>;
    return {
      at: o.paidAt,
      value: o.value,
      clickAt: o.click?.createdAt ?? null,
      cells: [
        o.status === "PAID" ? "Terbayar" : "Dibatalkan",
        o.items ?? "",
        o.buyerPhone,
        o.buyerName ?? "",
        o.buyerCity ?? "",
        MATCH[o.matchMethod] ?? o.matchMethod,
      ],
      tail: [o.click?.page.title ?? "", u.source ?? "", u.campaign ?? "", u.content ?? "", o.click?.device ?? "", META[o.capiStatus] ?? o.capiStatus, o.capiError ?? "", o.csName ? `${o.csName}${o.csLink ? ` (${o.csLink.label})` : ""}` : "Dashboard"],
    };
  });
  await writeAuditLog({ userId: user.id, brandId, action: "wa_order.export", meta: { count: orders.length, format } });
  const name = `order-wa-${brand.slug}-${new Date().toISOString().slice(0, 10)}.${format}`;
  const wib = (d: Date) => new Date(d.getTime() + 7 * 3600_000);

  if (format === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Order WA");
    ws.addRow(header).font = { bold: true };
    for (const r of rows) {
      const row = ws.addRow([wib(r.at), r.cells[0], r.value, ...r.cells.slice(1), r.clickAt ? wib(r.clickAt) : "", ...r.tail]);
      row.getCell(1).numFmt = "dd/mm/yyyy hh:mm";
      row.getCell(3).numFmt = "#,##0";
      for (const i of [2, 4, 5, 6, 7, 8]) row.getCell(i).numFmt = "@";
      if (r.clickAt) row.getCell(9).numFmt = "dd/mm/yyyy hh:mm";
    }
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.columns.forEach((c, i) => (c.width = Math.min(36, Math.max(12, String(header[i] ?? "").length + 4))));
    const buf = await wb.xlsx.writeBuffer();
    return new Response(new Uint8Array(buf as ArrayBuffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  }
  const iso = (d: Date) => wib(d).toISOString().slice(0, 16).replace("T", " ");
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) lines.push([iso(r.at), r.cells[0], r.value, ...r.cells.slice(1), r.clickAt ? iso(r.clickAt) : "", ...r.tail].map(csvCell).join(","));
  return new Response("﻿" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
