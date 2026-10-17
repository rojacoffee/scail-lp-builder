"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { invalidateBrandCache } from "@/lib/site";
import { invalidateExperiments } from "@/lib/experiments";
import { publishPage } from "@/lib/pages";
import type { Prisma } from "@/generated/prisma/client";

export type ExpState = { error?: string } | undefined;

const LABELS = ["A", "B", "C", "D"];

const CreateSchema = z.object({
  brandId: z.string().min(1),
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(80),
  controlPageId: z.string().min(1, "Pilih halaman utama (A)."),
  variantPageIds: z.array(z.string().min(1)).min(1, "Pilih minimal satu varian.").max(3, "Maksimal 3 varian selain A."),
  goal: z.string().regex(/^(cta|lead|cta:.{1,80})$/, "Goal tidak valid."),
  mode: z.enum(["SMART", "FIXED"]),
});

export async function createExperimentAction(_prev: ExpState, formData: FormData): Promise<ExpState> {
  const parsed = CreateSchema.safeParse({
    brandId: formData.get("brandId"),
    name: formData.get("name"),
    controlPageId: formData.get("controlPageId"),
    variantPageIds: formData.getAll("variantPageIds").map(String).filter(Boolean),
    goal: formData.get("goal"),
    mode: formData.get("mode"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const user = await getUserForBrand(d.brandId);
  if (!user) return { error: "Tidak diizinkan." };

  const ids = [d.controlPageId, ...d.variantPageIds.filter((id) => id !== d.controlPageId)];
  if (ids.length < 2) return { error: "Varian harus halaman yang berbeda dari A." };
  const pages = await prisma.page.findMany({ where: { id: { in: ids }, brandId: d.brandId, status: { not: "ARCHIVED" } } });
  if (pages.length !== ids.length) return { error: "Ada halaman yang tidak valid." };
  const busy = await prisma.experiment.findFirst({ where: { brandId: d.brandId, status: "RUNNING", controlPageId: d.controlPageId } });
  if (busy) return { error: "Halaman A ini sedang dipakai A/B test lain yang berjalan." };

  const exp = await prisma.experiment.create({
    data: {
      brandId: d.brandId,
      name: d.name,
      controlPageId: d.controlPageId,
      goal: d.goal,
      mode: d.mode,
      variants: { create: ids.map((pageId, i) => ({ pageId, label: LABELS[i], weight: Math.round(100 / ids.length) })) },
    },
  });
  await writeAuditLog({ userId: user.id, brandId: d.brandId, action: "experiment.create", targetType: "experiment", targetId: exp.id });
  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: d.brandId } });
  redirect(`/app/b/${brand.slug}/experiments/${exp.id}`);
}

async function expForUser(id: string) {
  const exp = await prisma.experiment.findUnique({ where: { id }, include: { brand: true, variants: { include: { page: true } } } });
  if (!exp) return null;
  const user = await getUserForBrand(exp.brandId);
  return user ? { exp, user } : null;
}

function refresh(brandId: string, slug: string, id: string) {
  invalidateExperiments(brandId);
  // The entry URL switches between edge-cached and per-visitor responses.
  invalidateBrandCache(slug);
  revalidatePath(`/app/b/${slug}/experiments`, "layout");
  revalidatePath(`/app/b/${slug}/experiments/${id}`);
}

export async function startExperimentAction(id: string): Promise<ExpState> {
  const r = await expForUser(id);
  if (!r) return { error: "Tidak diizinkan." };
  const { exp } = r;
  if (exp.status === "RUNNING") return {};
  if (exp.status === "STOPPED") return { error: "Test yang sudah dihentikan tidak bisa dimulai lagi. Buat test baru." };
  const notLive = exp.variants.filter((v) => v.page.status !== "PUBLISHED");
  if (notLive.length) return { error: `Publish dulu varian ${notLive.map((v) => v.label).join(", ")} sebelum memulai.` };
  // One running test per entry URL: check and start under a lock on the control page,
  // so two starts at the same moment cannot both win.
  const started = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`exp-control:${exp.controlPageId}`}))`;
    const busy = await tx.experiment.findFirst({ where: { status: "RUNNING", controlPageId: exp.controlPageId, NOT: { id } }, select: { id: true } });
    if (busy) return false;
    const res = await tx.experiment.updateMany({ where: { id, status: "DRAFT" }, data: { status: "RUNNING", startedAt: new Date() } });
    return res.count === 1;
  });
  if (!started) return { error: "Halaman A sedang dipakai A/B test lain yang berjalan." };
  await writeAuditLog({ userId: r.user.id, brandId: exp.brandId, action: "experiment.start", targetType: "experiment", targetId: id });
  refresh(exp.brandId, exp.brand.slug, id);
  return {};
}

export async function stopExperimentAction(id: string): Promise<ExpState> {
  const r = await expForUser(id);
  if (!r) return { error: "Tidak diizinkan." };
  await prisma.experiment.update({ where: { id }, data: { status: "STOPPED", stoppedAt: new Date() } });
  await writeAuditLog({ userId: r.user.id, brandId: r.exp.brandId, action: "experiment.stop", targetType: "experiment", targetId: id });
  refresh(r.exp.brandId, r.exp.brand.slug, id);
  return {};
}

/** Stop the test and, when the winner is not A, publish its content as a new version of A (same URL). */
export async function applyWinnerAction(id: string, variantId: string): Promise<ExpState> {
  const r = await expForUser(id);
  if (!r) return { error: "Tidak diizinkan." };
  const { exp, user } = r;
  const winner = exp.variants.find((v) => v.id === variantId);
  if (!winner) return { error: "Varian tidak ditemukan." };
  if (winner.pageId !== exp.controlPageId) {
    const source = await prisma.page.findUnique({ where: { id: winner.pageId }, include: { publishedVersion: true } });
    if (!source?.publishedVersion) return { error: "Varian pemenang belum punya versi live." };
    const current = await prisma.page.findUnique({ where: { id: exp.controlPageId }, include: { publishedVersion: { select: { data: true } } } });
    if (!current) return { error: "Halaman A tidak ditemukan." };
    // Unpublished edits on A would be replaced by the winner: make that an explicit choice.
    if (current.publishedVersion && JSON.stringify(current.draftData) !== JSON.stringify(current.publishedVersion.data)) {
      return { error: "Halaman A punya perubahan draft yang belum dipublish. Publish atau batalkan perubahan itu dulu, lalu terapkan pemenang." };
    }
    const updated = await prisma.page.updateMany({
      where: { id: exp.controlPageId, draftRevision: current.draftRevision },
      data: { draftData: source.publishedVersion.data as Prisma.InputJsonValue, draftRevision: { increment: 1 }, updatedById: user.id },
    });
    if (updated.count === 0) return { error: "Draft halaman A baru saja berubah. Coba lagi." };
    const res = await publishPage(exp.controlPageId, user.id, current.draftRevision + 1);
    if (!res.ok) {
      // Put A's own draft back so a failed publish leaves nothing half-applied.
      await prisma.page.updateMany({
        where: { id: exp.controlPageId, draftRevision: current.draftRevision + 1 },
        data: { draftData: current.draftData as Prisma.InputJsonValue, draftRevision: { increment: 1 } },
      });
      return { error: res.error };
    }
  }
  await prisma.experiment.update({ where: { id }, data: { status: "STOPPED", stoppedAt: exp.stoppedAt ?? new Date(), winnerPageId: winner.pageId } });
  await writeAuditLog({ userId: user.id, brandId: exp.brandId, action: "experiment.apply_winner", targetType: "experiment", targetId: id, meta: { variant: winner.label } });
  refresh(exp.brandId, exp.brand.slug, id);
  return {};
}

export async function setWeightsAction(id: string, weights: Record<string, number>): Promise<ExpState> {
  const r = await expForUser(id);
  if (!r) return { error: "Tidak diizinkan." };
  for (const v of r.exp.variants) {
    const w = Math.round(Number(weights[v.id]));
    if (!Number.isFinite(w) || w < 0 || w > 100) return { error: "Bobot harus 0-100." };
  }
  if (r.exp.variants.every((v) => !Math.round(Number(weights[v.id])))) return { error: "Minimal satu varian harus punya bobot." };
  await prisma.$transaction(r.exp.variants.map((v) => prisma.experimentVariant.update({ where: { id: v.id }, data: { weight: Math.round(Number(weights[v.id])) } })));
  refresh(r.exp.brandId, r.exp.brand.slug, id);
  return {};
}

export async function deleteExperimentAction(id: string): Promise<ExpState> {
  const r = await expForUser(id);
  if (!r) return { error: "Tidak diizinkan." };
  if (r.exp.status === "RUNNING") return { error: "Hentikan test dulu sebelum menghapus." };
  await prisma.experiment.delete({ where: { id } });
  await writeAuditLog({ userId: r.user.id, brandId: r.exp.brandId, action: "experiment.delete", targetType: "experiment", targetId: id });
  refresh(r.exp.brandId, r.exp.brand.slug, id);
  redirect(`/app/b/${r.exp.brand.slug}/experiments`);
}
