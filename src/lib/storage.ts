import "server-only";
import { mkdir, readFile, rm, statfs, writeFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Asset storage. "local" writes under ./storage and serves through /lpb-media
// (dev, and until R2 credentials exist). "r2" writes to Cloudflare R2 and serves
// from ASSET_PUBLIC_BASE (e.g. https://assets.scail.id). PRD §6.5.

const DRIVER = process.env.STORAGE_DRIVER === "r2" ? "r2" : "local";
const LOCAL_ROOT = path.resolve(process.cwd(), "storage");

let s3: S3Client | null = null;
function r2(): S3Client {
  if (!s3) {
    s3 = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
      },
    });
  }
  return s3;
}

function safeKey(key: string): string {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error("invalid storage key");
  return key;
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  key = safeKey(key);
  if (DRIVER === "r2") {
    await r2().send(
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
    return;
  }
  const file = path.join(LOCAL_ROOT, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

/**
 * Uploaded originals are never public: they always go to local disk outside any
 * served prefix, whatever the driver (an R2 bucket here would be public).
 */
export async function putPrivateObject(key: string, body: Buffer): Promise<void> {
  const file = path.join(LOCAL_ROOT, safeKey(key));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

/** Remove a stored file (cleanup after a failed upload). Missing files are fine. */
export async function deleteObject(key: string): Promise<void> {
  key = safeKey(key);
  if (DRIVER === "r2" && !key.startsWith("raw/")) {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await r2().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key })).catch(() => {});
    return;
  }
  await rm(path.join(LOCAL_ROOT, key), { force: true }).catch(() => {});
}

/** Free bytes on the disk that holds local storage (the VPS is shared with other apps). */
export async function freeDiskBytes(): Promise<number> {
  try {
    await mkdir(LOCAL_ROOT, { recursive: true });
    const s = await statfs(LOCAL_ROOT);
    return s.bavail * s.bsize;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** Local driver only: read a stored file for the /lpb-media route. */
export async function readLocalObject(key: string): Promise<Buffer | null> {
  try {
    const file = path.join(LOCAL_ROOT, safeKey(key));
    if (!file.startsWith(LOCAL_ROOT + path.sep)) return null;
    return await readFile(file);
  } catch {
    return null;
  }
}

/** Remove every stored file of one brand: originals and public variants. */
export async function deleteBrandFiles(brandId: string, assets: { originalKey: string; variants: unknown }[]): Promise<void> {
  const prefix = publicUrl("");
  const keys = assets.flatMap((a) => [
    a.originalKey,
    ...Object.values((a.variants ?? {}) as Record<string, string>).flatMap((url) => (url.startsWith(prefix) ? [url.slice(prefix.length)] : [])),
  ]);
  for (const key of keys) await deleteObject(key).catch(() => {});
  if (DRIVER === "local" && /^[a-z0-9]+$/.test(brandId)) {
    // Anything a failed upload left behind.
    for (const dir of ["img", "raw"]) await rm(path.join(LOCAL_ROOT, dir, brandId), { recursive: true, force: true }).catch(() => {});
  }
}

export function publicUrl(key: string): string {
  if (DRIVER === "r2") return `${(process.env.ASSET_PUBLIC_BASE ?? "").replace(/\/$/, "")}/${key}`;
  // Root-relative so the same URL works on lp.scail.id, brand hosts and localhost.
  return `/lpb-media/${key}`;
}
