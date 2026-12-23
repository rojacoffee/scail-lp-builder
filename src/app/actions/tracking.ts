"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { invalidateBrandCache } from "@/lib/site";
import { CLARITY_RE, GA4_RE, META_PIXEL_RE, TIKTOK_PIXEL_RE, cleanIdList, scanCustomCode, type ScanResult } from "@/lib/tracking";
import { readCapiTokens, writeCapiTokens } from "@/lib/capi";
import { encryptSecret } from "@/lib/crypto";
import { newOciPassword } from "@/lib/google-oci";

async function brandFor(brandId: string) {
  const user = await getUserForBrand(brandId);
  if (!user) return null;
  const brand = await prisma.brand.findUnique({ where: { id: brandId } });
  return brand ? { user, brand } : null;
}

const PixelSchema = z.object({
  brandId: z.string().min(1),
  metaPixelIds: z.array(z.string()).max(10),
  tiktokPixelIds: z.array(z.string()).max(10),
  ga4: z.string().trim().toUpperCase(),
  clarity: z.string().trim().toLowerCase(),
  /** pixelId → new token; "" keeps the stored one, "-" removes it. Never echoed back. */
  capiTokens: z.record(z.string(), z.string().max(400)).default({}),
  testEventCode: z.string().trim().max(40).default(""),
});

export type TrackingState = { error?: string; ok?: string } | undefined;

export async function saveTrackingAction(input: z.input<typeof PixelSchema>): Promise<TrackingState> {
  const parsed = PixelSchema.safeParse(input);
  if (!parsed.success) return { error: "Data tidak valid." };
  const r = await brandFor(parsed.data.brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const { metaPixelIds, tiktokPixelIds, ga4, clarity } = parsed.data;

  const badMeta = metaPixelIds.map((s) => s.trim()).filter((s) => s && !META_PIXEL_RE.test(s));
  if (badMeta.length) return { error: `Meta Pixel ID harus angka 8-20 digit: ${badMeta.join(", ")}` };
  const badTiktok = tiktokPixelIds.map((s) => s.trim().toUpperCase()).filter((s) => s && !TIKTOK_PIXEL_RE.test(s));
  if (badTiktok.length) return { error: `TikTok Pixel ID tidak valid: ${badTiktok.join(", ")}` };
  if (ga4 && !GA4_RE.test(ga4)) return { error: "GA4 Measurement ID harus berformat G-XXXXXXX." };
  if (clarity && !CLARITY_RE.test(clarity)) return { error: "Clarity Project ID tidak valid." };

  const metaIds = cleanIdList(metaPixelIds, META_PIXEL_RE);
  if (parsed.data.testEventCode && !/^TEST[A-Z0-9]{2,30}$/i.test(parsed.data.testEventCode)) return { error: "Test event code biasanya berformat TEST12345." };
  const current = await prisma.trackingConfig.findUnique({ where: { brandId: r.brand.id } });
  const tokens = readCapiTokens(current?.metaCapiTokenEnc);
  for (const [pixelId, value] of Object.entries(parsed.data.capiTokens)) {
    const v = value.trim();
    // A token typed under a pixel that is being removed in the same save would be dropped silently below.
    if (v && v !== "-" && !metaIds.includes(pixelId)) return { error: `Pixel ${pixelId} dihapus dari daftar, jadi tokennya tidak bisa disimpan. Simpan pixel baru dulu, lalu tempel token di kolom pixel baru.` };
    if (v === "-") delete tokens[pixelId];
    else if (v) {
      if (!/^[A-Za-z0-9_-]{50,400}$/.test(v)) return { error: `Token Conversions API untuk ${pixelId} tidak valid.` };
      tokens[pixelId] = v;
    }
  }
  // Tokens of removed pixels go with them.
  for (const id of Object.keys(tokens)) if (!metaIds.includes(id)) delete tokens[id];
  const data = {
    metaPixelIds: metaIds,
    tiktokPixelIds: cleanIdList(tiktokPixelIds, TIKTOK_PIXEL_RE, true),
    ga4MeasurementId: ga4 || null,
    clarityProjectId: clarity || null,
    metaCapiTokenEnc: writeCapiTokens(tokens),
    metaTestEventCode: parsed.data.testEventCode.toUpperCase() || null,
  };
  await prisma.trackingConfig.upsert({ where: { brandId: r.brand.id }, create: { brandId: r.brand.id, ...data }, update: data });
  invalidateBrandCache(r.brand.slug);
  await writeAuditLog({
    userId: r.user.id,
    brandId: r.brand.id,
    action: "tracking.update",
    meta: { ...data, metaCapiTokenEnc: undefined, capiPixels: Object.keys(tokens) },
  });
  revalidatePath(`/app/b/${r.brand.slug}/tracking`);
  return { ok: "Pengaturan pixel tersimpan. Berlaku langsung di halaman yang sudah live." };
}

const CodeSchema = z.object({
  brandId: z.string().min(1),
  codeId: z.string().optional(),
  name: z.string().trim().min(1, "Nama wajib diisi.").max(80),
  position: z.enum(["HEAD", "BODY_END"]),
  html: z.string().max(20_000, "Kode maksimal 20.000 karakter."),
  active: z.boolean(),
});

export type CodeResult = { error?: string; ok?: boolean; scan?: ScanResult };

export async function saveCustomCodeAction(input: z.input<typeof CodeSchema>): Promise<CodeResult> {
  const parsed = CodeSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const r = await brandFor(parsed.data.brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const { codeId, name, position, html, active } = parsed.data;

  // Meta/TikTok base code always brings its own PageView, which would double
  // count on every pixel on the page. Those go into the structured fields instead.
  const scan = scanCustomCode(html);
  if (scan.blocked) return { scan };

  if (codeId) {
    const existing = await prisma.customCode.findFirst({ where: { id: codeId, brandId: r.brand.id } });
    if (!existing) return { error: "Kode tidak ditemukan." };
    await prisma.customCode.update({ where: { id: codeId }, data: { name, position, html, active, updatedById: r.user.id } });
  } else {
    const count = await prisma.customCode.count({ where: { brandId: r.brand.id, pageId: null } });
    if (count >= 30) return { error: "Maksimal 30 kode kustom per brand." };
    await prisma.customCode.create({ data: { brandId: r.brand.id, name, position, html, active, sortOrder: count, updatedById: r.user.id } });
  }
  invalidateBrandCache(r.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId: r.brand.id, action: codeId ? "custom_code.update" : "custom_code.create", meta: { name, position, active, length: html.length } });
  revalidatePath(`/app/b/${r.brand.slug}/tracking`);
  return { ok: true, scan };
}

export async function deleteCustomCodeAction(brandId: string, codeId: string): Promise<void> {
  const r = await brandFor(brandId);
  if (!r) return;
  await prisma.customCode.deleteMany({ where: { id: codeId, brandId } });
  invalidateBrandCache(r.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId, action: "custom_code.delete", targetId: codeId });
  revalidatePath(`/app/b/${r.brand.slug}/tracking`);
}

/** "Pindahkan ke Pixel terstruktur": add IDs found in a pasted base code. */
export async function adoptPixelIdsAction(brandId: string, metaIds: string[], tiktokIds: string[]): Promise<TrackingState> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const current = await prisma.trackingConfig.upsert({ where: { brandId }, create: { brandId }, update: {} });
  const data = {
    metaPixelIds: cleanIdList([...current.metaPixelIds, ...metaIds], META_PIXEL_RE),
    tiktokPixelIds: cleanIdList([...current.tiktokPixelIds, ...tiktokIds], TIKTOK_PIXEL_RE, true),
  };
  await prisma.trackingConfig.update({ where: { brandId }, data });
  invalidateBrandCache(r.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId, action: "tracking.adopt_from_code", meta: data });
  revalidatePath(`/app/b/${r.brand.slug}/tracking`);
  return { ok: "Pixel ID dipindahkan ke pengaturan Pixel." };
}

/** Limit a page to a subset of the brand's pixels; an empty list means "all brand pixels". */
export async function setPixelOverrideAction(pageId: string, ids: string[]): Promise<TrackingState> {
  const page = await prisma.page.findUnique({ where: { id: pageId }, include: { brand: { include: { tracking: true } } } });
  if (!page) return { error: "Halaman tidak ditemukan." };
  const r = await brandFor(page.brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const allowed = new Set([...(page.brand.tracking?.metaPixelIds ?? []), ...(page.brand.tracking?.tiktokPixelIds ?? [])]);
  const chosen = [...new Set(ids)].filter((id) => allowed.has(id));
  const pixelOverride = chosen.length === allowed.size ? [] : chosen;
  if (allowed.size > 0 && chosen.length === 0) return { error: "Pilih minimal satu pixel, atau aktifkan semua." };
  await prisma.page.update({ where: { id: pageId }, data: { pixelOverride } });
  invalidateBrandCache(r.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId: r.brand.id, action: "page.pixel_override", targetType: "page", targetId: pageId, meta: { pixelOverride } });
  revalidatePath(`/app/b/${r.brand.slug}/pages/${pageId}`);
  return { ok: "Pixel halaman ini tersimpan." };
}

/* ------------------------------------------- Google Ads offline conversions */

/** Save the conversion action name; the first save also makes the CSV password. "" turns the feed off. */
export async function saveGoogleOciAction(brandId: string, name: string, rotate = false): Promise<TrackingState> {
  const r = await brandFor(brandId);
  if (!r) return { error: "Tidak diizinkan." };
  const n = name.trim();
  if (n.length > 100 || /[",\r\n]/.test(n)) return { error: "Nama konversi maksimal 100 karakter, tanpa tanda kutip atau koma." };
  const current = await prisma.trackingConfig.findUnique({ where: { brandId } });
  const data = n
    ? { googleOciName: n, googleOciPassEnc: rotate || !current?.googleOciPassEnc ? encryptSecret(newOciPassword()) : current.googleOciPassEnc }
    : { googleOciName: null, googleOciPassEnc: null };
  await prisma.trackingConfig.upsert({ where: { brandId }, create: { brandId, ...data }, update: data });
  await writeAuditLog({ userId: r.user.id, brandId, action: "tracking.google_oci", meta: { name: n || null, rotate } });
  revalidatePath(`/app/b/${r.brand.slug}/tracking`);
  if (!n) return { ok: "Upload konversi Google Ads dimatikan. Link lama tidak bisa dipakai lagi." };
  return { ok: rotate ? "Password baru dibuat. Ganti juga password di jadwal upload Google Ads." : "Tersimpan." };
}
