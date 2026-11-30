import { NextResponse } from "next/server";
import sharp from "sharp";
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { getUserForBrand } from "@/lib/auth";
import { deleteObject, freeDiskBytes, publicUrl, putObject, putPrivateObject } from "@/lib/storage";
import { readBodyBytesLimited } from "@/lib/body";
import { rateLimit } from "@/lib/rate-limit";
import { csrfCheck } from "@/lib/csrf";
import type { ImageValue } from "@/blocks/media";

const MAX_BYTES = 15 * 1024 * 1024;
const WIDTHS = [480, 768, 1080];
// Format is taken from the decoded file, never from the client's label.
const DECODED: Record<string, { mime: string; ext: string }> = {
  jpeg: { mime: "image/jpeg", ext: "jpg" },
  png: { mime: "image/png", ext: "png" },
  webp: { mime: "image/webp", ext: "webp" },
  gif: { mime: "image/gif", ext: "gif" },
};
// 100 megapixels covers 48/50/108MP phone photos while bounding decoder memory.
const MAX_PIXELS = 100_000_000;
// Animated GIFs decode every frame at once: cap the whole strip lower.
const MAX_ANIMATED_PIXELS = 60_000_000;
// Per-brand storage budget and daily upload count, so one account cannot fill the shared disk.
const BRAND_QUOTA_BYTES = 2 * 1024 ** 3;
const BRAND_DAILY_UPLOADS = 300;
const MIN_FREE_DISK = 5 * 1024 ** 3;

function toImageValue(asset: { id: string; variants: unknown; width: number | null; height: number | null }): ImageValue {
  const variants = (asset.variants ?? {}) as Record<string, string>;
  const largest = Object.keys(variants).map(Number).sort((a, b) => b - a)[0];
  return { assetId: asset.id, src: variants[String(largest)] ?? "", variants, width: asset.width, height: asset.height };
}

const PAGE_SIZE = 60;

/** Newest first, filename search, cursor pagination (60 per page). */
/** brand and file id from a library image link (any host, any size), e.g. /lpb-media/img/<brand>/<id>-1080.webp */
function libraryFileId(link: string): { brandId: string; id: string } | null {
  let path: string;
  try {
    path = new URL(link.trim(), "https://lp.invalid").pathname;
  } catch {
    return null;
  }
  const m = path.match(/\/img\/([a-z0-9]{10,40})\/([A-Za-z0-9_-]{8,40})-\d{2,5}\.webp$/);
  return m ? { brandId: m[1], id: m[2] } : null;
}

export async function GET(req: Request, ctx: RouteContext<"/api/brands/[brandId]/assets">) {
  const { brandId } = await ctx.params;
  const user = await getUserForBrand(brandId);
  if (!user) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 403 });

  const url = new URL(req.url);
  // A pasted image link: resolve it to this brand's library image, with all its sizes.
  const link = url.searchParams.get("url");
  if (link !== null) {
    const file = libraryFileId(link);
    if (!file) return NextResponse.json({ error: "Link ini bukan gambar dari library LP Builder. Upload gambarnya dulu." }, { status: 422 });
    if (file.brandId !== brandId) return NextResponse.json({ error: "Gambar ini milik brand lain. Upload ke brand ini dulu." }, { status: 403 });
    const asset = await prisma.asset.findFirst({ where: { brandId, status: "READY", originalKey: { startsWith: `raw/${brandId}/${file.id}.` } } });
    if (!asset) return NextResponse.json({ error: "Gambar tidak ditemukan di library brand ini." }, { status: 404 });
    return NextResponse.json({ image: toImageValue(asset) });
  }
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

  // Read at most the file limit plus multipart overhead, also for chunked bodies
  // without Content-Length, and only then parse the multipart data.
  const body = await readBodyBytesLimited(req, MAX_BYTES + 64 * 1024);
  if ("error" in body) {
    return NextResponse.json({ error: body.error === 413 ? "Ukuran file maksimal 15 MB" : "Upload terputus. Coba lagi." }, { status: body.error });
  }
  const form = await new Response(new Uint8Array(body.bytes), { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "File tidak ditemukan" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Ukuran file maksimal 15 MB" }, { status: 413 });

  const free = await freeDiskBytes();
  if (free < MIN_FREE_DISK) {
    console.error("upload refused: disk almost full", free);
    return NextResponse.json({ error: "Penyimpanan server sedang penuh. Hubungi tim Scail." }, { status: 507 });
  }

  const input = Buffer.from(await file.arrayBuffer());
  const id = nanoid(16);

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    // Header only (no pixel decode), so the size check below can give a clear message.
    meta = await sharp(input, { limitInputPixels: false }).metadata();
  } catch {
    return NextResponse.json({ error: "Gambar tidak bisa dibaca" }, { status: 422 });
  }
  const real = meta.format ? DECODED[meta.format] : undefined;
  if (!real) return NextResponse.json({ error: "Format harus JPG, PNG, WebP, atau GIF" }, { status: 415 });
  const pages = meta.pages ?? 1;
  const animated = real.mime === "image/gif" && pages > 1;
  const pixels = (meta.width ?? 0) * (meta.pageHeight ?? meta.height ?? 0);
  if (pixels > MAX_PIXELS || (animated && pixels * pages > MAX_ANIMATED_PIXELS)) {
    return NextResponse.json(
      { error: animated ? "GIF terlalu besar (ukuran × jumlah frame). Kecilkan ukuran atau kurangi frame." : "Resolusi gambar terlalu besar (maksimal 100 megapiksel). Kecilkan dulu sebelum upload." },
      { status: 413 },
    );
  }
  const SHARP_OPTS = { limitInputPixels: animated ? MAX_ANIMATED_PIXELS : MAX_PIXELS };
  // Originals are private (never served); only the WebP variants are public.
  const originalKey = `raw/${brandId}/${id}.${real.ext}`;

  // Quota check and the asset row that claims it happen under a per-brand lock, so
  // parallel uploads cannot all see the last free slot. Failed uploads stop counting.
  const reserved = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`upload:${brandId}`}))`;
    const since = new Date(Date.now() - 24 * 60 * 60_000);
    // Bytes: failed uploads have their files removed, so they stop counting.
    // Daily count: every attempt counts, failed or not.
    const [used, today] = await Promise.all([
      tx.asset.aggregate({ where: { brandId, status: { not: "FAILED" } }, _sum: { bytes: true } }),
      tx.asset.count({ where: { brandId, createdAt: { gte: since } } }),
    ]);
    if ((used._sum.bytes ?? 0) + file.size > BRAND_QUOTA_BYTES) return { error: "Kuota penyimpanan brand ini (2 GB) sudah penuh. Hubungi tim Scail.", status: 507 } as const;
    if (today >= BRAND_DAILY_UPLOADS) return { error: "Batas upload harian brand ini tercapai. Coba lagi besok.", status: 429 } as const;
    const asset = await tx.asset.create({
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
    return { asset } as const;
  });
  if ("error" in reserved) return NextResponse.json({ error: reserved.error }, { status: reserved.status });
  const { asset } = reserved;

  // Every file written for this upload, so a failure can remove all of them.
  const written: string[] = [];
  try {
    written.push(originalKey);
    await putPrivateObject(originalKey, input);
    const sourceWidth = meta.autoOrient?.width ?? meta.width ?? WIDTHS[WIDTHS.length - 1];
    // Never upscale: only emit widths up to the source width (at least one variant).
    // Never upscale, but keep the full source width as the largest variant: a 640px
    // image would otherwise only get a 480px file and look softer than the original.
    const widths = WIDTHS.filter((w) => w <= sourceWidth);
    if (sourceWidth < WIDTHS[WIDTHS.length - 1] && !widths.includes(sourceWidth)) widths.push(sourceWidth);

    const variants: Record<string, string> = {};
    let finalW: number | null = null;
    let finalH: number | null = null;
    for (const w of widths) {
      // WebP output carries no EXIF/GPS: sharp drops metadata unless asked to keep it.
      const { data, info } = await sharp(input, { ...SHARP_OPTS, animated })
        .rotate()
        .resize({ width: w, withoutEnlargement: true })
        .webp({ quality: 85, effort: 4 })
        .toBuffer({ resolveWithObject: true });
      const key = `img/${brandId}/${id}-${w}.webp`;
      written.push(key);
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
    // Remove whatever was written so a failed upload leaves nothing on disk.
    await Promise.all(written.map((key) => deleteObject(key)));
    await prisma.asset.update({ where: { id: asset.id }, data: { status: "FAILED" } });
    return NextResponse.json({ error: "Gambar tidak bisa diproses" }, { status: 422 });
  }
}
