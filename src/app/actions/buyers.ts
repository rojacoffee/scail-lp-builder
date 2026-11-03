"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { BUYER_SOURCES, MAX_BUYERS_PER_BRAND, guessMapping, guessSource, mapRows, maskName, readSheet, cleanCity, type Mapping } from "@/lib/buyers";

type Preview = {
  error?: string;
  headers?: string[];
  mapping?: Mapping;
  source?: string;
  rows?: number;
  sample?: { name: string; city: string; product: string; date: string }[];
};

async function brandFor(brandId: string) {
  const user = await getUserForBrand(brandId);
  if (!user) return null;
  const brand = await prisma.brand.findUnique({ where: { id: brandId }, select: { id: true, slug: true } });
  return brand ? { user, brand } : null;
}

const fmtDate = (d: Date | null) => (d ? d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : "—");

/** Read the file and guess which columns hold name, city, product and order time. */
export async function previewBuyerImportAction(brandId: string, formData: FormData): Promise<Preview> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  if (!rateLimit(`buyer-read:${brandId}`, 60, 10 * 60_000).ok) return { error: "Terlalu sering. Coba lagi beberapa menit lagi." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file dulu." };
  const sheet = await readSheet(file);
  if ("error" in sheet) return { error: sheet.error };
  const mapping = guessMapping(sheet.headers);
  return { headers: sheet.headers, mapping, source: guessSource(sheet.headers, file.name), rows: sheet.rows.length };
}

const CommitInput = z.object({
  name: z.coerce.number().int().min(0),
  city: z.coerce.number().int().min(-1),
  product: z.coerce.number().int().min(-1),
  date: z.coerce.number().int().min(-1),
  source: z.enum(BUYER_SOURCES),
  fixedDate: z.string().max(20).optional(),
  dryRun: z.enum(["0", "1"]),
});

/** dryRun=1 shows what would be imported (masked like the visitor sees it); dryRun=0 stores it. */
export async function commitBuyerImportAction(brandId: string, formData: FormData): Promise<Preview & { ok?: string; imported?: number }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  if (!rateLimit(`buyer-read:${brandId}`, 60, 10 * 60_000).ok) return { error: "Terlalu sering. Coba lagi beberapa menit lagi." };
  const parsed = CommitInput.safeParse(Object.fromEntries([...formData.entries()].filter(([k]) => k !== "file")));
  if (!parsed.success) return { error: "Pilihan kolom tidak valid." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file dulu." };
  const sheet = await readSheet(file);
  if ("error" in sheet) return { error: sheet.error };
  const { name, city, product, date, source, fixedDate, dryRun } = parsed.data;
  const n = sheet.headers.length;
  if (name >= n || city >= n || product >= n || date >= n) return { error: "Pilihan kolom tidak valid." };
  let fixed: Date | null = null;
  if (date < 0) {
    const m = (fixedDate ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return { error: "File tanpa kolom tanggal: isi tanggal order untuk semua baris." };
    fixed = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00+07:00`);
  }
  const map = { name, city, product, date };
  const res = mapRows(sheet, map, fixed);
  const skipped = [
    res.skippedNoName ? `${res.skippedNoName} tanpa nama` : "",
    res.skippedNoDate ? `${res.skippedNoDate} tanggalnya tidak terbaca` : "",
    res.duplicates ? `${res.duplicates} baris dobel` : "",
  ].filter(Boolean);
  if (dryRun === "1") {
    return {
      rows: res.rows.length,
      sample: res.rows.slice(0, 6).map((x) => ({ name: maskName(x.name), city: cleanCity(x.city) ?? "—", product: x.product ?? "—", date: fmtDate(x.orderedAt) })),
      ok: skipped.length ? `Dilewati: ${skipped.join(", ")}.` : undefined,
    };
  }
  if (!rateLimit(`buyer-import:${brandId}`, 20, 60 * 60_000).ok) return { error: "Terlalu banyak import. Coba lagi nanti." };
  if (res.rows.length === 0) return { error: "Tidak ada baris yang bisa diimport." };
  const existing = await prisma.buyerProof.count({ where: { brandId } });
  if (existing + res.rows.length > MAX_BUYERS_PER_BRAND) return { error: `Maksimal ${MAX_BUYERS_PER_BRAND.toLocaleString("id-ID")} data pembeli per brand. Hapus data lama dulu.` };
  const batchId = `imp_${randomBytes(6).toString("hex")}`;
  for (let i = 0; i < res.rows.length; i += 1000) {
    await prisma.buyerProof.createMany({
      data: res.rows.slice(i, i + 1000).map((x) => ({ brandId, name: x.name, city: x.city, product: x.product, orderedAt: x.orderedAt, source, batchId })),
    });
  }
  await writeAuditLog({ userId: r.user.id, brandId, action: "buyers.import", meta: { rows: res.rows.length, source, file: file.name.slice(0, 80), batchId } });
  revalidatePath(`/app/b/${r.brand.slug}/buyers`);
  return { ok: `${res.rows.length.toLocaleString("id-ID")} pembeli diimport.${skipped.length ? ` Dilewati: ${skipped.join(", ")}.` : ""}`, imported: res.rows.length };
}

const AddInput = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi.").max(80),
  city: z.string().trim().max(60).optional(),
  product: z.string().trim().max(120).optional(),
  source: z.enum(BUYER_SOURCES),
  orderedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Tanggal order tidak valid."),
});

export async function addBuyerAction(brandId: string, input: z.input<typeof AddInput>): Promise<{ error?: string; ok?: string }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const parsed = AddInput.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Isian tidak valid." };
  const orderedAt = new Date(`${parsed.data.orderedAt}:00+07:00`);
  if (orderedAt.getTime() > Date.now() + 5 * 60_000) return { error: "Tanggal order tidak boleh di masa depan." };
  if ((await prisma.buyerProof.count({ where: { brandId } })) >= MAX_BUYERS_PER_BRAND) return { error: "Batas data pembeli tercapai." };
  await prisma.buyerProof.create({
    data: { brandId, name: parsed.data.name, city: parsed.data.city || null, product: parsed.data.product || null, source: parsed.data.source, orderedAt },
  });
  revalidatePath(`/app/b/${r.brand.slug}/buyers`);
  return { ok: "Pembeli ditambahkan." };
}

export async function deleteBuyersAction(brandId: string, target: { ids?: string[]; batchId?: string; all?: boolean }): Promise<{ error?: string; ok?: string }> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const where = target.all
    ? { brandId }
    : target.batchId
      ? { brandId, batchId: target.batchId }
      : target.ids && target.ids.length > 0 && target.ids.length <= 500
        ? { brandId, id: { in: target.ids } }
        : null;
  if (!where) return { error: "Tidak ada yang dipilih." };
  const res = await prisma.buyerProof.deleteMany({ where });
  await writeAuditLog({ userId: r.user.id, brandId, action: "buyers.delete", meta: { count: res.count, batch: target.batchId ?? null, all: !!target.all } });
  revalidatePath(`/app/b/${r.brand.slug}/buyers`);
  return { ok: `${res.count.toLocaleString("id-ID")} data dihapus.` };
}
