import "server-only";
import { decryptSecret } from "@/lib/crypto";

/**
 * Scalev public API v3 (https://dev.scalev.com). Business API key, server side only.
 * Used to push a page from the editor to a Scalev HTML Mode page with Scalev's own
 * checkout (orders, shipping, payment) under our content.
 */

const BASE = "https://api.scalev.com/v3";

export type BrandScalev = { keyEnc?: string; keyHint?: string };
export type PageScalev = {
  pageId?: number;
  slug?: string;
  storeId?: number;
  variantIds?: number[];
  bundleIds?: number[];
  fbPixelIds?: number[];
  tiktokPixelIds?: number[];
  afterSubmit?: AfterSubmit;
  formTitle?: string;
  form?: {
    title: string;
    buttonText: string;
    accent: string;
    askEmail: boolean;
    compare?: Record<string, number>;
    couriers?: string[];
    shipPromo?: { code: string; max: number; javaOnly: boolean; codFullOnly: boolean } | null;
  };
  waToOrder?: boolean;
  submitEvent?: string;
  sentAt?: string;
  published?: boolean;
};
export type AfterSubmit = "success_page" | "direct_to_whatsapp" | "order_page";

export function readBrandScalev(v: unknown): BrandScalev {
  return v && typeof v === "object" ? (v as BrandScalev) : {};
}
export function readPageScalev(v: unknown): PageScalev {
  return v && typeof v === "object" ? (v as PageScalev) : {};
}
export function scalevKey(v: unknown): string | null {
  const s = readBrandScalev(v);
  return s.keyEnc ? decryptSecret(s.keyEnc) : null;
}

export class ScalevError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: unknown,
  ) {
    super(message);
  }
}

/** Best human message out of a Scalev error body (shapes vary: message, error, errors[]). */
function errorText(status: number, body: unknown): string {
  if (typeof body === "string" && body.trim()) return body.trim().slice(0, 300);
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const errs = b.errors;
    if (Array.isArray(errs) && errs.length) {
      return errs
        .slice(0, 4)
        .map((e) => (e && typeof e === "object" ? [(e as Record<string, unknown>).field, (e as Record<string, unknown>).message ?? (e as Record<string, unknown>).code].filter(Boolean).join(": ") : String(e)))
        .join("; ");
    }
    if (errs && typeof errs === "object") {
      return Object.entries(errs as Record<string, unknown>)
        .slice(0, 4)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : JSON.stringify(v)}`)
        .join("; ");
    }
    for (const k of ["message", "error", "detail"]) if (typeof b[k] === "string") return b[k] as string;
  }
  if (status === 401) return "API key Scalev ditolak.";
  if (status === 403) return "API key Scalev tidak punya izin (scope) untuk aksi ini.";
  if (status === 429) return "Terlalu banyak request ke Scalev. Coba lagi sebentar.";
  return `Scalev error ${status}`;
}

export async function scalevFetch<T>(key: string, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(BASE + path, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* plain text body (e.g. some 429s) */
  }
  if (!res.ok) throw new ScalevError(errorText(res.status, body), res.status, body);
  return body as T;
}

type Paged<T> = { data: T[]; has_next?: boolean; next_cursor?: string | null };

/** Follows cursor pagination (capped, these lists are small). */
async function listAll<T>(key: string, path: string, max = 500): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null | undefined;
  for (let i = 0; i < 20; i++) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await scalevFetch<Paged<T> | T[]>(key, `${path}${sep}page_size=100${cursor ? `&next_cursor=${encodeURIComponent(cursor)}` : ""}`);
    const rows = Array.isArray(r) ? r : (r.data ?? []);
    out.push(...rows);
    if (Array.isArray(r) || !r.has_next || !r.next_cursor || out.length >= max) break;
    cursor = r.next_cursor;
  }
  return out;
}

export type ScalevStore = { id: number; name: string };
export type ScalevVariant = { id: number; name: string; price: number | null; sku?: string | null };
export type ScalevProduct = { id: number; name: string; visible: boolean; variants: ScalevVariant[] };
export type ScalevBundle = { id: number; name: string; options: { id: number; name: string; price: number | null; visible: boolean }[] };
export type ScalevPixel = { id: number; name: string; pixelId: string; capi?: boolean };

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() && !isNaN(Number(v)) ? Number(v) : null);
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

export async function listStores(key: string): Promise<ScalevStore[]> {
  const rows = await listAll<Record<string, unknown>>(key, "/stores/simplified");
  return rows.map((r) => ({ id: Number(r.id), name: str(r.name ?? r.display ?? r.id) }));
}

export async function listProducts(key: string, storeId: number): Promise<ScalevProduct[]> {
  const rows = await listAll<Record<string, unknown>>(key, `/stores/${storeId}/products`);
  return rows.map((p) => ({
    id: Number(p.id),
    name: str(p.display || p.name),
    visible: p.is_visible !== false,
    variants: (Array.isArray(p.variants) ? p.variants : []).map((v: Record<string, unknown>) => ({
      id: Number(v.id),
      name: str(v.fullname || v.name || v.sku || v.id),
      price: num(v.price),
      sku: (v.sku as string) ?? null,
    })),
  }));
}

export async function listBundles(key: string, storeId: number): Promise<ScalevBundle[]> {
  const rows = await listAll<Record<string, unknown>>(key, `/stores/${storeId}/bundles`);
  return rows.map((b) => ({
    id: Number(b.id),
    name: str(b.display || b.name),
    options: (Array.isArray(b.bundle_price_options) ? b.bundle_price_options : []).map((o: Record<string, unknown>) => ({
      id: Number(o.id),
      name: str(o.name),
      price: num(o.price),
      visible: o.is_visible !== false,
    })),
  }));
}

async function listPixels(key: string, path: string): Promise<ScalevPixel[]> {
  const rows = await listAll<Record<string, unknown>>(key, path);
  return rows.map((p) => ({ id: Number(p.id), name: str(p.name || p.display), pixelId: str(p.pixel_id ?? p.code ?? ""), capi: p.is_conversion_api === true }));
}
export const listFbPixels = (key: string) => listPixels(key, "/fb-pixels");
export const listTiktokPixels = (key: string) => listPixels(key, "/tiktok-pixels");

export type ScalevPage = { id: number; slug: string; unique_id?: string; is_published?: boolean; current_page_display_id?: number | null; store_id?: number | null };
export type ScalevDisplay = { id: number; version?: number; tracking_config_revision?: string | null };

export const createPage = (key: string, body: unknown) => scalevFetch<ScalevPage>(key, "/pages", { method: "POST", body });
export const getPage = (key: string, id: number) => scalevFetch<ScalevPage>(key, `/pages/${id}`);
export const updatePage = (key: string, id: number, body: unknown) => scalevFetch<ScalevPage>(key, `/pages/${id}`, { method: "PATCH", body });
export const createDisplay = (key: string, pageId: number, body: unknown) => scalevFetch<ScalevDisplay>(key, `/pages/${pageId}/page-displays`, { method: "POST", body });
export const getDisplay = (key: string, pageId: number, id: number) => scalevFetch<ScalevDisplay>(key, `/pages/${pageId}/page-displays/${id}`);

/**
 * Scalev rejects a new display whose tracking settings are based on an older revision
 * (e.g. after the page was published or edited in the Scalev dashboard). Returns the
 * revision of the newest display so the next one is accepted.
 */
export async function latestTrackingRevision(key: string, pageId: number): Promise<string | null> {
  const r = await scalevFetch<Paged<ScalevDisplay> | ScalevDisplay[]>(key, `/pages/${pageId}/page-displays?page_size=100`);
  const rows = Array.isArray(r) ? r : (r.data ?? []);
  const newest = rows.reduce<ScalevDisplay | null>((a, b) => (!a || b.id > a.id ? b : a), null);
  if (!newest) return null;
  const d = newest.tracking_config_revision !== undefined ? newest : await getDisplay(key, pageId, newest.id);
  return d.tracking_config_revision ?? null;
}
