"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { brandPageUrl } from "@/lib/hosts";
import { SPEED_TESTS_PER_BRAND_PER_DAY, draftSpeedToken, liveUrlOf, runPageSpeed } from "@/lib/pagespeed";

/** Run one Google PageSpeed (mobile) test of the live page or the saved draft. Takes 20-60 s. */
export async function runSpeedTestAction(pageId: string, target: "live" | "draft"): Promise<{ error?: string; ok?: string }> {
  const page = await prisma.page.findUnique({ where: { id: pageId }, include: { brand: { select: { id: true, slug: true } } } });
  if (!page || page.status === "ARCHIVED") return { error: "Halaman tidak ditemukan." };
  const user = await getUserForBrand(page.brandId);
  if (!user) return { error: "Tidak diizinkan." };

  const since = new Date(Date.now() - 24 * 3600_000);
  const [today, running] = await Promise.all([
    prisma.speedTest.count({ where: { brandId: page.brandId, createdAt: { gte: since } } }),
    prisma.speedTest.count({ where: { pageId, status: "RUNNING", createdAt: { gte: new Date(Date.now() - 3 * 60_000) } } }),
  ]);
  if (running) return { error: "Tes untuk halaman ini masih berjalan." };
  if (today >= SPEED_TESTS_PER_BRAND_PER_DAY) return { error: `Batas ${SPEED_TESTS_PER_BRAND_PER_DAY} tes per hari untuk brand ini tercapai. Coba lagi besok.` };

  let url: string | null;
  if (target === "live") {
    url = await liveUrlOf(pageId);
    if (!url) return { error: "Halaman belum live. Pakai Tes draft." };
  } else {
    // A signed 15-minute link on the brand host renders the saved draft like a live page.
    url = `${brandPageUrl(page.brand.slug, null).replace(/\/$/, "")}/__lpb-speed/${draftSpeedToken(pageId)}`;
  }

  const test = await prisma.speedTest.create({
    data: { brandId: page.brandId, pageId, versionId: target === "live" ? page.publishedVersionId : null, url: target === "live" ? url : "draft", createdById: user.id },
  });
  const res = await runPageSpeed(url);
  if ("error" in res) {
    await prisma.speedTest.update({ where: { id: test.id }, data: { status: "FAILED", error: res.error } });
  } else {
    await prisma.speedTest.update({ where: { id: test.id }, data: { status: "DONE", ...res } });
  }
  await writeAuditLog({ userId: user.id, brandId: page.brandId, action: "page.speed_test", targetType: "page", targetId: pageId, meta: { target, ok: !("error" in res) } });
  revalidatePath(`/app/b/${page.brand.slug}/pages/${pageId}/speed`);
  return "error" in res ? { error: res.error } : { ok: `Skor ${res.score ?? "?"} dari 100.` };
}
