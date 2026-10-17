"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { brandHasRoomForPage, freeSlug, MAX_PAGES_PER_BRAND, slugify, validatePageSlug } from "@/lib/pages";
import { invalidateBrandCache } from "@/lib/site";
import { EMPTY_PAGE } from "@/lib/page-data";
import { normalizeWaNumber } from "@/blocks/action";
import type { Prisma } from "@/generated/prisma/client";

export type PageFormState = { error?: string } | undefined;

/** Give every block a fresh id so copies never share ids with their source. */
function reId(data: unknown): unknown {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      const obj = node as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) out[k] = walk(v);
      if (typeof obj.type === "string" && obj.props && typeof obj.props === "object") {
        (out.props as Record<string, unknown>).id = `${obj.type}-${crypto.randomUUID()}`;
      }
      return out;
    }
    return node;
  };
  return walk(data);
}

const CreateSchema = z.object({
  brandId: z.string().min(1),
  title: z.string().trim().min(2, "Judul minimal 2 karakter.").max(120),
  slug: z.string().trim().toLowerCase().max(80).optional(),
  templateId: z.string().optional(),
  // Wizard quick-fill (all optional).
  mainUrl: z.string().trim().max(500).regex(/^https?:\/\/\S+$/, "Link toko harus diawali https://").optional(),
  waNumber: z.string().trim().max(20).optional(),
  defaultEvent: z.enum(["", "ViewContent", "AddToWishlist", "AddToCart", "InitiateCheckout"]).optional(),
});

// Buttons that point somewhere else than the main store keep an empty link.
const OTHER_STORE_ICONS = new Set(["tokopedia", "tiktok", "instagram", "globe", "pin", "phone"]);

/** Fill template buttons from the wizard: main store link, default pixel event, WhatsApp number. */
function quickFill(data: unknown, opts: { mainUrl?: string; event?: string; wa?: string }): unknown {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== "object") return node;
    const obj = { ...(node as Record<string, unknown>) };
    for (const [k, v] of Object.entries(obj)) obj[k] = walk(v);
    const action = obj.action as Record<string, unknown> | undefined;
    if (action && typeof action === "object" && "metaEvent" in action) {
      const a = { ...action };
      if (a.type === "url") {
        if (opts.mainUrl && !String(a.url ?? "").trim() && !OTHER_STORE_ICONS.has(String(obj.icon ?? ""))) a.url = opts.mainUrl;
        if (opts.event) a.metaEvent = opts.event;
      } else if (a.type === "whatsapp") {
        if (opts.event) a.metaEvent = "Contact";
        if (opts.wa && !String(a.waNumber ?? "").trim()) a.waNumber = opts.wa;
      }
      obj.action = a;
    }
    // Lead forms that continue to WhatsApp.
    if (obj.after !== undefined && "waTemplate" in obj && opts.wa && !String(obj.waNumber ?? "").trim()) obj.waNumber = opts.wa;
    return obj;
  };
  return walk(data);
}

export async function createPageAction(_prev: PageFormState, formData: FormData): Promise<PageFormState> {
  const parsed = CreateSchema.safeParse({
    brandId: formData.get("brandId"),
    title: formData.get("title"),
    slug: formData.get("slug") || undefined,
    templateId: formData.get("templateId") || undefined,
    mainUrl: formData.get("mainUrl") || undefined,
    waNumber: formData.get("waNumber") || undefined,
    defaultEvent: formData.get("defaultEvent") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { brandId, title, templateId, mainUrl, waNumber, defaultEvent } = parsed.data;
  const user = await getUserForBrand(brandId);
  if (!user) return { error: "Tidak diizinkan." };
  if (!(await brandHasRoomForPage(brandId))) return { error: `Maksimal ${MAX_PAGES_PER_BRAND} halaman per brand. Pindahkan halaman lama ke Sampah dulu.` };

  const slug = parsed.data.slug || slugify(title);
  const slugError = validatePageSlug(slug);
  if (slugError) return { error: slugError };
  if (await prisma.page.findUnique({ where: { brandId_slug: { brandId, slug } } })) return { error: "Slug sudah dipakai halaman lain di brand ini." };

  let data: unknown = { ...EMPTY_PAGE, root: { props: { title } } };
  if (templateId) {
    const template = await prisma.template.findUnique({ where: { id: templateId } });
    if (!template) return { error: "Template tidak ditemukan." };
    const t = template.data as { root?: { props?: Record<string, unknown> } };
    data = reId({ ...t, root: { ...(t.root ?? {}), props: { ...(t.root?.props ?? {}), title } } });
    // Links are stored as typed; buttons turn marketplace links into app links at render time.
    // The WhatsApp number only goes into this page; the brand default stays an admin setting.
    const wa = waNumber ? normalizeWaNumber(waNumber) : "";
    data = quickFill(data, { mainUrl, event: defaultEvent || undefined, wa: wa.length >= 9 && wa.length <= 15 ? wa : undefined });
  }

  const brand = await prisma.brand.findUniqueOrThrow({ where: { id: brandId } });
  const page = await prisma.page.create({
    data: { brandId, title, slug, draftData: data as Prisma.InputJsonValue, updatedById: user.id },
  });
  // The first page of a brand becomes its home page (brand.scail.id/).
  if (!brand.homePageId) await prisma.brand.update({ where: { id: brandId }, data: { homePageId: page.id } });

  await writeAuditLog({ userId: user.id, brandId, action: "page.create", targetType: "page", targetId: page.id, meta: { templateId: templateId ?? null } });
  redirect(`/app/editor/${page.id}`);
}

async function pageForUser(pageId: string) {
  const page = await prisma.page.findUnique({ where: { id: pageId }, include: { brand: true } });
  if (!page) return null;
  const user = await getUserForBrand(page.brandId);
  return user ? { page, user } : null;
}

export async function setHomePageAction(pageId: string): Promise<void> {
  const r = await pageForUser(pageId);
  if (!r || r.page.status === "ARCHIVED") return;
  await prisma.brand.update({ where: { id: r.page.brandId }, data: { homePageId: pageId } });
  invalidateBrandCache(r.page.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "brand.set_home", targetType: "page", targetId: pageId });
  revalidatePath(`/app/b/${r.page.brand.slug}`);
}

export async function unpublishPageAction(pageId: string): Promise<void> {
  const r = await pageForUser(pageId);
  if (!r) return;
  const res = await prisma.page.updateMany({ where: { id: pageId, status: "PUBLISHED" }, data: { status: "UNPUBLISHED" } });
  if (res.count === 0) return;
  invalidateBrandCache(r.page.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "page.unpublish", targetType: "page", targetId: pageId });
  revalidatePath(`/app/b/${r.page.brand.slug}`);
}

export async function republishPageAction(pageId: string): Promise<void> {
  const r = await pageForUser(pageId);
  if (!r || !r.page.publishedVersionId) return;
  // Only an offline page goes live again; a page in the trash must be restored first.
  const res = await prisma.page.updateMany({ where: { id: pageId, status: "UNPUBLISHED", publishedVersionId: { not: null } }, data: { status: "PUBLISHED" } });
  if (res.count === 0) return;
  invalidateBrandCache(r.page.brand.slug);
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "page.republish", targetType: "page", targetId: pageId });
  revalidatePath(`/app/b/${r.page.brand.slug}`);
}

/** Pages that an A/B test points at cannot leave without breaking the test. */
async function experimentUsing(pageId: string, runningOnly: boolean) {
  const status = runningOnly ? { status: "RUNNING" as const } : {};
  return prisma.experiment.findFirst({
    where: { ...status, OR: [{ controlPageId: pageId }, { variants: { some: { pageId } } }] },
    select: { name: true },
  });
}

export type TrashResult = { error?: string } | undefined;

export async function trashPageAction(pageId: string): Promise<TrashResult> {
  const r = await pageForUser(pageId);
  if (!r || r.page.status === "ARCHIVED") return { error: "Halaman tidak ditemukan." };
  const running = await experimentUsing(pageId, true);
  if (running) return { error: `Halaman dipakai di A/B test "${running.name}" yang sedang jalan. Hentikan test-nya dulu.` };
  // Moving to trash takes the page offline and frees its slug; restore puts the slug back if still free.
  await prisma.$transaction([
    prisma.page.update({
      where: { id: pageId },
      // Base shortened first so the suffix always fits and the original slug is really freed.
      data: { status: "ARCHIVED", trashedAt: new Date(), trashedFromSlug: r.page.slug, slug: `${r.page.slug.slice(0, 60)}-arsip-${Date.now().toString(36)}` },
    }),
    prisma.brand.updateMany({ where: { id: r.page.brandId, homePageId: pageId }, data: { homePageId: null } }),
  ]);
  invalidateBrandCache(r.page.brand.slug, [r.page.slug]);
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "page.trash", targetType: "page", targetId: pageId });
  revalidatePath(`/app/b/${r.page.brand.slug}`);
}

export async function restorePageAction(pageId: string): Promise<TrashResult> {
  const r = await pageForUser(pageId);
  if (!r || r.page.status !== "ARCHIVED") return { error: "Halaman tidak ada di Sampah." };
  const wanted = r.page.trashedFromSlug || r.page.slug.replace(/-arsip-[a-z0-9]+$/, "");
  const taken = await prisma.page.findUnique({ where: { brandId_slug: { brandId: r.page.brandId, slug: wanted } } });
  const slug = taken ? await freeSlug(r.page.brandId, wanted, "pulih") : wanted;
  if (!slug) return { error: "Tidak bisa memulihkan: link halaman sudah dipakai." };
  // Restored pages stay offline until someone puts them live again.
  await prisma.page.update({
    where: { id: pageId },
    data: { slug, status: r.page.publishedVersionId ? "UNPUBLISHED" : "DRAFT", trashedAt: null, trashedFromSlug: null },
  });
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "page.restore", targetType: "page", targetId: pageId, meta: { slug } });
  revalidatePath(`/app/b/${r.page.brand.slug}`);
  return taken ? { error: `Dipulihkan dengan link /${slug} karena /${wanted} sudah dipakai halaman lain.` } : undefined;
}

export async function deletePagePermanentlyAction(pageId: string): Promise<TrashResult> {
  const r = await pageForUser(pageId);
  if (!r || r.page.status !== "ARCHIVED") return { error: "Hanya halaman di Sampah yang bisa dihapus permanen." };
  const used = await experimentUsing(pageId, false);
  if (used) return { error: `Halaman masih tercatat di A/B test "${used.name}". Hapus test-nya dulu supaya hasil test tidak hilang diam-diam.` };
  // Leads keep their data (pageId set to null); versions, page code and AI reviews go with the page.
  await prisma.page.delete({ where: { id: pageId } });
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "page.delete", targetType: "page", targetId: pageId, meta: { title: r.page.title } });
  revalidatePath(`/app/b/${r.page.brand.slug}/trash`);
}

export async function duplicatePageAction(pageId: string): Promise<void> {
  const r = await pageForUser(pageId);
  if (!r || !(await brandHasRoomForPage(r.page.brandId))) return;
  const slug = await freeSlug(r.page.brandId, r.page.slug, "salinan");
  if (!slug) return;
  const copy = await prisma.page.create({
    data: {
      brandId: r.page.brandId,
      title: `${r.page.title} (salinan)`,
      slug,
      draftData: reId(r.page.draftData) as Prisma.InputJsonValue,
      updatedById: r.user.id,
    },
  });
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "page.duplicate", targetType: "page", targetId: copy.id, meta: { from: pageId } });
  redirect(`/app/editor/${copy.id}`);
}

const SettingsSchema = z.object({
  pageId: z.string().min(1),
  title: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().max(80),
  noindex: z.boolean(),
});

export async function updatePageSettingsAction(_prev: PageFormState, formData: FormData): Promise<PageFormState & { ok?: boolean }> {
  const parsed = SettingsSchema.safeParse({
    pageId: formData.get("pageId"),
    title: formData.get("title"),
    slug: formData.get("slug"),
    noindex: formData.get("noindex") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const r = await pageForUser(parsed.data.pageId);
  if (!r) return { error: "Tidak diizinkan." };
  const slugError = validatePageSlug(parsed.data.slug);
  if (slugError) return { error: slugError };
  if (parsed.data.slug !== r.page.slug && (await prisma.page.findUnique({ where: { brandId_slug: { brandId: r.page.brandId, slug: parsed.data.slug } } }))) {
    return { error: "Slug sudah dipakai halaman lain." };
  }
  await prisma.page.update({ where: { id: r.page.id }, data: { title: parsed.data.title, slug: parsed.data.slug, noindex: parsed.data.noindex } });
  invalidateBrandCache(r.page.brand.slug, parsed.data.slug !== r.page.slug ? [r.page.slug] : []);
  await writeAuditLog({ userId: r.user.id, brandId: r.page.brandId, action: "page.settings", targetType: "page", targetId: r.page.id, meta: { slug: parsed.data.slug } });
  revalidatePath(`/app/b/${r.page.brand.slug}`);
  return { ok: true };
}
