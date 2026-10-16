import { NextResponse } from "next/server";
import sharp from "sharp";
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { publicUrl, putObject } from "@/lib/storage";
import { rateLimit } from "@/lib/rate-limit";
import { csrfCheck } from "@/lib/csrf";
import type { ImageValue } from "@/blocks/media";

const MAX_BYTES = 15 * 1024 * 1024;
const WIDTHS = [480, 768, 1080];
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
// Format is taken from the decoded file, never from the client's label.
const DECODED: Record<string, { mime: string; ext: string }> = {
  jpeg: { mime: "image/jpeg", ext: "jpg" },
  png: { mime: "image/png", ext: "png" },
  webp: { mime: "image/webp", ext: "webp" },
  gif: { mime: "image/gif", ext: "gif" },
};
// 40 megapixels: far above any banner, low enough to bound decoder memory.
const SHARP_OPTS = { limitInputPixels: 40_000_000 };

function toImageValue(asset: { id: string; variants: unknown; width: number | null; height: number | null }): ImageValue {
  const variants = (asset.variants ?? {}) as Record<string, string>;
  const largest = Object.keys(variants).map(Number).sort((a, b) => b - a)[0];
  return { assetId: asset.id, src: variants[String(largest)] ?? "", variants, width: asset.width, height: asset.height };
}

const PAGE_SIZE = 60;

/** Newest first, filename search, cursor pagination (60 per page). */
export async function GET(req: Request, ctx: RouteContext<"/api/brands/[brandId]/assets">) {
  const { brandId } = await ctx.params;
  const user = await getUserForBrand(brandId);
  if (!user) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 403 });

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const cursor = url.searchParams.get("cursor");
  const where = { brandId, status: "READY" as const, kind: "IMAGE" as const, ...(q ? { originalName: { contains: q, mode: "insensitive" as const } } : {}) };
  const [assets, total] = await Promise.all([
    prisma.asset.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
    prisma.asset.count({ where }),
  ]);
  const page = assets.slice(0, PAGE_SIZE);
  return NextResponse.json({
    assets: page.map((a) => ({ ...toImageValue(a), id: a.id, originalName: a.originalName, createdAt: a.createdAt })),
    nextCursor: assets.length > PAGE_SIZE ? page[page.length - 1].id : null,
    total,
  });
}

export async function POST(req: Request, ctx: RouteContext<"/api/brands/[brandId]/assets">) {
  const csrf = csrfCheck(req);
  if (csrf) return csrf;
  const { brandId } = await ctx.params;
  const user = await getUserForBrand(brandId);
  if (!user) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 403 });

  if (!rateLimit(`upload:${user.id}`, 60, 60_000).ok) {
    return NextResponse.json({ error: "Terlalu banyak upload. Tunggu sebentar." }, { status: 429 });
  }

  // Refuse oversized uploads before buffering the multipart body.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) {
    return NextResponse.json({ error: "Ukuran file maksimal 15 MB" }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "File tidak ditemukan" }, { status: 400 });
  if (!ACCEPTED.has(file.type)) return NextResponse.json({ error: "Format harus JPG, PNG, WebP, atau GIF" }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Ukuran file maksimal 15 MB" }, { status: 413 });

  const input = Buffer.from(await file.arrayBuffer());
  const id = nanoid(16);

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    // rotate() applies EXIF orientation so phone photos are upright.
    meta = await sharp(input, SHARP_OPTS).rotate().metadata();
  } catch {
    return NextResponse.json({ error: "Gambar tidak bisa dibaca" }, { status: 422 });
  }
  const real = meta.format ? DECODED[meta.format] : undefined;
  if (!real) return NextResponse.json({ error: "Format harus JPG, PNG, WebP, atau GIF" }, { status: 415 });
  // Originals are private (never served); only the WebP variants are public.
  const originalKey = `raw/${brandId}/${id}.${real.ext}`;

  const asset = await prisma.asset.create({
    data: {
      brandId,
      kind: "IMAGE",
      originalName: file.name.slice(0, 200),
      originalKey,
      mime: real.mime,
      bytes: file.size,
      uploadedById: user.id,
      status: "PROCESSING",
    },
  });

  try {
    await putObject(originalKey, input, real.mime);
    const sourceWidth = meta.autoOrient?.width ?? meta.width ?? WIDTHS[WIDTHS.length - 1];
    // Never upscale: only emit widths up to the source width (at least one variant).
    const widths = WIDTHS.filter((w) => w <= sourceWidth);
    if (widths.length === 0) widths.push(sourceWidth);

    const variants: Record<string, string> = {};
    let finalW: number | null = null;
    let finalH: number | null = null;
    const animated = real.mime === "image/gif" && (meta.pages ?? 1) > 1;
    for (const w of widths) {
      // WebP output carries no EXIF/GPS: sharp drops metadata unless asked to keep it.
      const { data, info } = await sharp(input, { ...SHARP_OPTS, animated })
        .rotate()
        .resize({ width: w, withoutEnlargement: true })
        .webp({ quality: 80, effort: 4 })
        .toBuffer({ resolveWithObject: true });
      const key = `img/${brandId}/${id}-${w}.webp`;
      await putObject(key, data, "image/webp");
      variants[String(w)] = publicUrl(key);
      finalW = info.width;
      finalH = animated ? Math.round(info.height / (meta.pages ?? 1)) : info.height;
    }

    const ready = await prisma.asset.update({
      where: { id: asset.id },
      data: { status: "READY", variants, width: finalW, height: finalH },
    });
    return NextResponse.json({ image: toImageValue(ready) }, { status: 201 });
  } catch (err) {
    console.error("asset processing failed", err);
    await prisma.asset.update({ where: { id: asset.id }, data: { status: "FAILED" } });
    return NextResponse.json({ error: "Gambar tidak bisa diproses" }, { status: 422 });
  }
}
