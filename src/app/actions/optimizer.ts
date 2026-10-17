"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { readAnalyticsFilters, wibDate } from "@/lib/analytics/queries";
import { buildOptimizerContext } from "@/lib/ai/context";
import { runOptimizer, type OptimizerResult } from "@/lib/ai/optimizer";
import { applyOps } from "@/lib/ai/apply";
import { brandHasRoomForPage, freeSlug } from "@/lib/pages";
import type { PageData } from "@/blocks/render";
import type { Prisma } from "@/generated/prisma/client";

const g = globalThis as unknown as { __lpbAiRunning?: Set<string> };
const running = (g.__lpbAiRunning ??= new Set());

const AI_PER_PAGE_DAY = 10;
const AI_PER_BRAND_DAY = 30;
const AI_OVERALL_DAY = 150;

export async function runOptimizerAction(pageId: string, days: number): Promise<{ error?: string; reviewId?: string }> {
  const page = await prisma.page.findUnique({ where: { id: pageId }, include: { brand: true } });
  if (!page) return { error: "Halaman tidak ditemukan." };
  const user = await getUserForBrand(page.brandId);
  if (!user) return { error: "Tidak diizinkan." };
  if (running.has(pageId)) return { error: "Analisa untuk halaman ini masih berjalan." };
  if (!rateLimit(`ai-brand-burst:${page.brandId}`, 3, 60_000).ok) return { error: "Terlalu banyak analisa sekaligus. Tunggu sebentar." };
  // Reserve one run before calling the model: the check and the reservation happen
  // under one lock, and the ledger is the audit log, which deleting a page or its
  // reviews does not erase. The model quota is shared with other apps.
  const since = new Date(Date.now() - 24 * 60 * 60_000);
  const verdict = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ai-quota'))`;
    const used = { action: "ai.reserve", createdAt: { gte: since } };
    const [perPage, perBrand, overall] = await Promise.all([
      tx.auditLog.count({ where: { ...used, targetId: pageId } }),
      tx.auditLog.count({ where: { ...used, brandId: page.brandId } }),
      tx.auditLog.count({ where: used }),
    ]);
    if (perPage >= AI_PER_PAGE_DAY) return `Batas ${AI_PER_PAGE_DAY} analisa per halaman per hari tercapai.`;
    if (perBrand >= AI_PER_BRAND_DAY) return `Batas ${AI_PER_BRAND_DAY} analisa per brand per hari tercapai.`;
    if (overall >= AI_OVERALL_DAY) return "Kuota AI hari ini sudah habis. Coba lagi besok.";
    await tx.auditLog.create({ data: { userId: user.id, brandId: page.brandId, action: "ai.reserve", targetType: "page", targetId: pageId } });
    return null;
  });
  if (verdict) return { error: verdict };

  const span = [7, 14, 30].includes(days) ? days : 14;
  const f = readAnalyticsFilters({ from: wibDate(span - 1), to: wibDate(0) });
  running.add(pageId);
  try {
    const context = await buildOptimizerContext(pageId, f);
    const run = await runOptimizer(context);
    const review = await prisma.aiReview.create({
      data: {
        brandId: page.brandId,
        pageId,
        versionId: page.publishedVersionId,
        rangeFrom: f.from,
        rangeTo: f.to,
        model: run.ok ? run.model : process.env.AI_OPTIMIZER_MODEL || "",
        status: run.ok ? "DONE" : "FAILED",
        input: context as unknown as Prisma.InputJsonValue,
        output: run.ok ? (run.result as unknown as Prisma.InputJsonValue) : undefined,
        error: run.ok ? null : run.error,
        createdById: user.id,
      },
    });
    await writeAuditLog({ userId: user.id, brandId: page.brandId, action: "ai.optimize", targetType: "page", targetId: pageId, meta: { reviewId: review.id, ok: run.ok } });
    revalidatePath(`/app/b/${page.brand.slug}/pages/${pageId}/optimizer`);
    return run.ok ? { reviewId: review.id } : { error: run.error, reviewId: review.id };
  } finally {
    running.delete(pageId);
  }
}

/** Apply chosen suggestions to the page's saved draft, or to a new draft copy for an A/B test. */
export async function applySuggestionsAction(reviewId: string, suggestionIds: string[], mode: "draft" | "variant"): Promise<{ error?: string; ok?: string }> {
  const review = await prisma.aiReview.findUnique({ where: { id: reviewId }, include: { page: { include: { brand: true, publishedVersion: true } } } });
  if (!review?.output) return { error: "Hasil analisa tidak ditemukan." };
  const user = await getUserForBrand(review.brandId);
  if (!user) return { error: "Tidak diizinkan." };
  const result = review.output as unknown as OptimizerResult;
  const chosen = result.suggestions.filter((s) => suggestionIds.includes(s.id) && s.ops.length);
  if (chosen.length === 0) return { error: "Pilih minimal satu saran yang bisa diterapkan." };
  const ops = chosen.flatMap((s) => s.ops);
  const page = review.page;

  if (mode === "draft") {
    const report = applyOps(page.draftData as unknown as PageData, ops);
    if (report.applied === 0) return { error: `Tidak ada perubahan yang bisa diterapkan. ${report.skipped.join("; ")}` };
    // Compare-and-set on the revision read above: an editor save in between wins, nothing is overwritten.
    const res = await prisma.page.updateMany({
      where: { id: page.id, draftRevision: page.draftRevision, status: { not: "ARCHIVED" } },
      data: { draftData: report.data as unknown as Prisma.InputJsonValue, draftRevision: { increment: 1 }, updatedById: user.id },
    });
    if (res.count === 0) return { error: "Draft halaman baru saja berubah. Muat ulang halaman ini lalu terapkan lagi." };
    await prisma.aiReview.update({ where: { id: reviewId }, data: { appliedIds: [...new Set([...review.appliedIds, ...chosen.map((s) => s.id)])] } });
    await writeAuditLog({ userId: user.id, brandId: review.brandId, action: "ai.apply_draft", targetType: "page", targetId: page.id, meta: { reviewId, applied: report.applied } });
    revalidatePath(`/app/b/${page.brand.slug}`);
    return { ok: `${report.applied} perubahan masuk ke draft${report.skipped.length ? ` (${report.skipped.length} dilewati)` : ""}. Buka editor untuk cek, lalu Publish.` };
  }

  // Variant: copy of the live version (or draft) with the changes, as a new unpublished page.
  const base = (page.publishedVersion?.data ?? page.draftData) as unknown as PageData;
  const report = applyOps(base, ops);
  if (report.applied === 0) return { error: `Tidak ada perubahan yang bisa diterapkan. ${report.skipped.join("; ")}` };
  // Fresh block ids so the copy never shares ids with page A.
  const reId = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(reId);
    if (!node || typeof node !== "object") return node;
    const obj = Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, reId(v)]));
    if (typeof obj.type === "string" && obj.props && typeof obj.props === "object") (obj.props as Record<string, unknown>).id = `${obj.type}-${crypto.randomUUID()}`;
    return obj;
  };
  if (!(await brandHasRoomForPage(page.brandId))) return { error: "Brand ini sudah mencapai batas jumlah halaman. Pindahkan halaman lama ke Sampah dulu." };
  const slug = await freeSlug(page.brandId, page.slug, "ai");
  if (!slug) return { error: "Tidak bisa membuat link untuk varian. Hapus beberapa varian lama dulu." };
  const copy = await prisma.page.create({
    data: { brandId: page.brandId, title: `${page.title} (varian AI)`, slug, draftData: reId(report.data) as Prisma.InputJsonValue, updatedById: user.id },
  });
  await prisma.aiReview.update({ where: { id: reviewId }, data: { appliedIds: [...new Set([...review.appliedIds, ...chosen.map((s) => s.id)])] } });
  await writeAuditLog({ userId: user.id, brandId: review.brandId, action: "ai.create_variant", targetType: "page", targetId: copy.id, meta: { reviewId, from: page.id } });
  redirect(`/app/editor/${copy.id}`);
}

export async function savePlaybookAction(brandId: string, text: string): Promise<{ error?: string; ok?: string }> {
  const user = await getUserForBrand(brandId);
  if (!user) return { error: "Tidak diizinkan." };
  const playbook = text.trim().slice(0, 3000);
  const brand = await prisma.brand.update({ where: { id: brandId }, data: { playbook: playbook || null } });
  await writeAuditLog({ userId: user.id, brandId, action: "brand.playbook", meta: { length: playbook.length } });
  revalidatePath(`/app/b/${brand.slug}/settings`);
  return { ok: "Strategi brand tersimpan. Dipakai AI optimizer di analisa berikutnya." };
}
