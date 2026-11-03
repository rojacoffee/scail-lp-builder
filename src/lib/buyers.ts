import "server-only";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { prisma } from "@/lib/prisma";
import type { BuyerSource } from "@/generated/prisma/client";

// Real buyers for the "baru beli" notification. Brands import their own order
// exports (Shopee, TikTok Shop, offline, WhatsApp) or type buyers in; only a
// name, city, product and order time are kept, never phone numbers or addresses.

export const BUYER_SOURCES = ["SHOPEE", "TIKTOK", "TOKOPEDIA", "WHATSAPP", "OFFLINE", "LP", "OTHER"] as const;
export const SOURCE_LABEL: Record<BuyerSource, string> = {
  SHOPEE: "Shopee",
  TIKTOK: "TikTok Shop",
  TOKOPEDIA: "Tokopedia",
  WHATSAPP: "WhatsApp",
  OFFLINE: "Toko offline",
  LP: "Form LP",
  OTHER: "Lainnya",
};
export const MAX_BUYERS_PER_BRAND = 50_000;
export const MAX_IMPORT_ROWS = 20_000;
// Server actions accept up to 4 MB (next.config.ts); an export of a few thousand orders is far below that.
export const MAX_IMPORT_BYTES = 3.5 * 1024 * 1024;
// .xlsx is a zip: a small file can expand to gigabytes. Every entry is
// inflated once with a byte budget before ExcelJS sees the file.
const MAX_XLSX_UNZIPPED = 40 * 1024 * 1024;
const MAX_XLSX_ENTRY = 30 * 1024 * 1024;
const MAX_XLSX_ENTRIES = 300;

async function xlsxTooBig(buf: Buffer): Promise<string | null> {
  let zip: JSZip;
  try {
    // No checkCRC32 here: it would inflate every entry fully before the budget below runs.
    zip = await JSZip.loadAsync(buf, { createFolders: false });
  } catch {
    return "File Excel tidak bisa dibaca. Simpan ulang sebagai .xlsx atau .csv.";
  }
  const entries = Object.values(zip.files).filter((e) => !e.dir);
  if (entries.length > MAX_XLSX_ENTRIES) return "Isi file Excel tidak wajar. Simpan ulang sebagai .csv.";
  const tooBig = "Isi file Excel terlalu besar. Pecah jadi beberapa file, atau simpan sebagai .csv.";
  // Count the bytes that really come out (declared sizes in a zip can lie),
  // stopping an entry as soon as it passes the budget.
  let total = 0;
  for (const e of entries) {
    const over = await new Promise<boolean>((resolve) => {
      let size = 0;
      const stream = e.nodeStream("nodebuffer");
      stream.on("data", (chunk: Buffer) => {
        size += chunk.length;
        total += chunk.length;
        if (size > MAX_XLSX_ENTRY || total > MAX_XLSX_UNZIPPED) {
          stream.removeAllListeners();
          stream.on("error", () => {});
          (stream as unknown as { destroy?: () => void }).destroy?.();
          stream.pause();
          resolve(true);
        }
      });
      stream.on("end", () => resolve(false));
      stream.on("error", () => resolve(true));
    });
    if (over) return tooBig;
  }
  return null;
}

/* ----------------------------------------------------------------- parsing */

export type Sheet = { headers: string[]; rows: (string | Date | null)[][] };

function cellValue(v: ExcelJS.CellValue): string | Date | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if ("result" in v && v.result !== undefined) return cellValue(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("text" in v) return String(v.text);
    return null;
  }
  return String(v);
}

/** Minimal CSV reader (RFC 4180 quotes; comma, semicolon or tab separated). */
function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.indexOf("\n") === -1 ? undefined : text.indexOf("\n"));
  const sep = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out.filter((r) => r.some((x) => x.trim()));
}

/** Read the first sheet of an .xlsx or a .csv file into headers + rows. */
export async function readSheet(file: File): Promise<Sheet | { error: string }> {
  if (file.size > MAX_IMPORT_BYTES) return { error: "File maksimal 3,5 MB. Pecah jadi beberapa file, atau simpan sebagai .csv." };
  const name = file.name.toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());
  let grid: (string | Date | null)[][];
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    grid = parseCsv(buf.toString("utf8").replace(/^﻿/, ""));
  } else if (name.endsWith(".xlsx")) {
    const tooBig = await xlsxTooBig(buf);
    if (tooBig) return { error: tooBig };
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    } catch {
      return { error: "File Excel tidak bisa dibaca. Simpan ulang sebagai .xlsx atau .csv." };
    }
    const ws = wb.worksheets[0];
    if (!ws) return { error: "File tidak punya sheet." };
    grid = [];
    ws.eachRow({ includeEmpty: false }, (r) => {
      const values = (r.values as ExcelJS.CellValue[]).slice(1);
      grid.push(values.map(cellValue));
    });
  } else {
    return { error: "Format harus .xlsx atau .csv. File .xls lama: buka di Excel lalu simpan sebagai .xlsx." };
  }
  // Some exports put a title row above the header: take the first row with 3+ filled cells.
  const headerAt = grid.findIndex((r) => r.filter((c) => c !== null && String(c).trim()).length >= 3);
  if (headerAt === -1) return { error: "Tidak menemukan baris judul kolom di file." };
  const headers = grid[headerAt].map((h, i) => String(h ?? "").trim() || `Kolom ${i + 1}`);
  const rows = grid.slice(headerAt + 1).filter((r) => r.some((c) => c !== null && String(c).trim()));
  if (rows.length > MAX_IMPORT_ROWS) return { error: `Maksimal ${MAX_IMPORT_ROWS.toLocaleString("id-ID")} baris per file. Pecah file-nya.` };
  return { headers, rows };
}

export type Mapping = { name: number; city: number; product: number; date: number };

const GUESS: Record<keyof Mapping, RegExp[]> = {
  // Recipient names read better than marketplace usernames.
  name: [/nama penerima|recipient|penerima/i, /nama pembeli|buyer name|customer name|nama pelanggan|^nama$|^name$/i, /username|pembeli|buyer|customer/i],
  city: [/kota\/kabupaten|regency and city|kabupaten\/kota/i, /kota|city|kabupaten|regency/i],
  product: [/nama produk|product name|nama barang|item name/i, /produk|product|barang|item|sku/i],
  date: [/waktu pesanan dibuat|created time|order created|tanggal pesanan|order date|waktu pembayaran|paid time/i, /tanggal|date|waktu|time|created/i],
};

export function guessMapping(headers: string[]): Mapping {
  const pick = (k: keyof Mapping) => {
    for (const re of GUESS[k]) {
      const i = headers.findIndex((h) => re.test(h));
      if (i !== -1) return i;
    }
    return -1;
  };
  return { name: pick("name"), city: pick("city"), product: pick("product"), date: pick("date") };
}

export function guessSource(headers: string[], fileName: string): BuyerSource {
  const all = `${headers.join(" ")} ${fileName}`.toLowerCase();
  if (/shopee|no\. pesanan|username \(pembeli\)/.test(all)) return "SHOPEE";
  if (/tiktok|order id|recipient|regency and city/.test(all)) return "TIKTOK";
  if (/tokopedia|invoice/.test(all)) return "TOKOPEDIA";
  return "OTHER";
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };

/** Order time from a cell: Excel date, ISO, dd/mm/yyyy (or mm/dd/yyyy with AM/PM), "30 Okt 2026". Times without a zone are WIB. */
export function parseOrderDate(v: string | Date | null): Date | null {
  if (v instanceof Date) {
    // exceljs reads sheet times as UTC wall-clock; the shop's clock is WIB.
    return Number.isNaN(v.getTime()) ? null : new Date(v.getTime() - 7 * 3600_000);
  }
  const s = String(v ?? "").trim();
  if (!s) return null;
  const wib = (y: number, mo: number, d: number, h = 0, mi = 0, se = 0) => {
    if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
    return new Date(Date.UTC(y, mo - 1, d, h - 7, mi, se));
  };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
      const d = new Date(s);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    return wib(+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i);
  if (m) {
    let [a, b] = [+m[1], +m[2]];
    let h = +(m[4] ?? 0);
    const ampm = m[7]?.toUpperCase();
    if (ampm) {
      // AM/PM exports (TikTok) write month first.
      [a, b] = [b, a];
      if (ampm === "PM" && h < 12) h += 12;
      if (ampm === "AM" && h === 12) h = 0;
    } else if (b > 12 && a <= 12) [a, b] = [b, a];
    return wib(+m[3], b, a, h, +(m[5] ?? 0), +(m[6] ?? 0));
  }
  m = s.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})(?:[ ,]+(\d{1,2})[:.](\d{2}))?/i);
  if (m && MONTHS[m[2].toLowerCase()]) return wib(+m[3], MONTHS[m[2].toLowerCase()], +m[1], +(m[4] ?? 0), +(m[5] ?? 0));
  return null;
}

const clean = (v: string | Date | null, max: number) =>
  (v instanceof Date ? "" : String(v ?? ""))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

export type ImportRow = { name: string; city: string | null; product: string | null; orderedAt: Date };

/** Rows to store, plus how many were skipped and why. Same buyer + product + time counts once (one row per item in exports). */
export function mapRows(sheet: Sheet, map: Mapping, fixedDate: Date | null): { rows: ImportRow[]; skippedNoName: number; skippedNoDate: number; duplicates: number } {
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  let skippedNoName = 0;
  let skippedNoDate = 0;
  let duplicates = 0;
  for (const r of sheet.rows) {
    const name = map.name >= 0 ? clean(r[map.name], 80) : "";
    if (!name) {
      skippedNoName++;
      continue;
    }
    const orderedAt = map.date >= 0 ? parseOrderDate(r[map.date] ?? null) : fixedDate;
    if (!orderedAt || orderedAt.getTime() > Date.now() + 24 * 3600_000) {
      skippedNoDate++;
      continue;
    }
    const city = map.city >= 0 ? clean(r[map.city], 60) || null : null;
    const product = map.product >= 0 ? clean(r[map.product], 120) || null : null;
    const key = `${name}|${product}|${orderedAt.getTime()}`;
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    rows.push({ name, city, product, orderedAt });
  }
  return { rows, skippedNoName, skippedNoDate, duplicates };
}

/* ------------------------------------------------------------- displaying */

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, p: string, c: string) => p + c.toUpperCase());

/** "rina sulistya" → "Rina S.", "rinashop_99" → "Ri***". Full names never leave the server. */
export function maskName(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s) return "Seseorang";
  if (/^[\w.]+$/.test(s) && (/\d|_|\./.test(s) || s.length > 14)) return `${s.slice(0, 2)}***`;
  const words = s.split(" ").filter((w) => /\p{L}/u.test(w));
  if (words.length === 0) return `${s.slice(0, 2)}***`;
  const first = titleCase(words[0]).slice(0, 14);
  return words[1] ? `${first} ${words[1][0].toUpperCase()}.` : first;
}

/** "KAB. BANDUNG BARAT" → "Bandung Barat", "KOTA JAKARTA SELATAN" → "Jakarta Selatan". */
export function cleanCity(raw: string | null): string | null {
  if (!raw) return null;
  const s = raw.replace(/^(kota adm(inistrasi)?\.?|kota|kab(upaten)?\.?|regency|city of)\s+/i, "").replace(/\s+(regency|city)$/i, "").trim();
  return s ? titleCase(s).slice(0, 40) : null;
}

export type ProofItem = { n: string; c: string | null; pr: string | null; s: string; t: number; k: "buy" | "lead" };

export type ProofQuery = { sources: BuyerSource[] | null; products: string[]; maxAgeDays: number; includeLeads: boolean };

/** Masked, recent items for one notification block (newest first). */
export async function proofItems(brandId: string, q: ProofQuery): Promise<{ items: ProofItem[]; weekCount: number }> {
  const since = new Date(Date.now() - Math.max(1, Math.min(365, q.maxAgeDays)) * 86400_000);
  const productFilter = q.products.length ? { OR: q.products.map((p) => ({ product: { contains: p, mode: "insensitive" as const } })) } : {};
  const where = { brandId, orderedAt: { gte: since, lte: new Date() }, ...(q.sources ? { source: { in: q.sources } } : {}), ...productFilter };
  const weekAgo = new Date(Date.now() - 7 * 86400_000);
  const [buyers, weekBuyers] = await Promise.all([
    prisma.buyerProof.findMany({ where, orderBy: { orderedAt: "desc" }, take: 40, select: { name: true, city: true, product: true, source: true, orderedAt: true } }),
    prisma.buyerProof.count({ where: { ...where, orderedAt: { gte: weekAgo, lte: new Date() } } }),
  ]);
  const items: ProofItem[] = buyers.map((b) => ({ n: maskName(b.name), c: cleanCity(b.city), pr: b.product, s: b.source.toLowerCase(), t: b.orderedAt.getTime(), k: "buy" }));
  if (q.includeLeads) {
    const leads = await prisma.lead.findMany({
      where: { brandId, status: { in: ["NEW", "CONTACTED", "INTERESTED", "CLOSED_WON"] }, createdAt: { gte: since }, name: { not: null } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { name: true, fields: true, createdAt: true },
    });
    for (const l of leads) {
      const v = (l.fields as { values?: Record<string, string> })?.values ?? {};
      const city = v.kota ?? v.city ?? v.kabupaten ?? null;
      items.push({ n: maskName(l.name ?? ""), c: cleanCity(city), pr: null, s: "lp", t: l.createdAt.getTime(), k: "lead" });
    }
    items.sort((a, b) => b.t - a.t);
  }
  return { items: items.slice(0, 40), weekCount: weekBuyers };
}
