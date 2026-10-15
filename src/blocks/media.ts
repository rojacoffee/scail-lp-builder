// Image values stored inside page data. URLs are baked in at upload time so
// rendering a published page never needs a database lookup per image.

export type ImageValue = {
  assetId: string;
  /** Largest variant, used as src fallback. */
  src: string;
  /** width → url, e.g. { "480": "...", "768": "...", "1080": "..." } */
  variants: Record<string, string>;
  width: number | null;
  height: number | null;
};

/** Only absolute http(s) URLs or root-relative paths may reach src/href attributes. */
export function safeUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const u = url.trim();
  return /^(https?:\/\/|\/(?!\/))/i.test(u) ? u : null;
}

export function isImage(v: unknown): v is ImageValue {
  return !!v && typeof v === "object" && !!safeUrl((v as ImageValue).src);
}

export function srcSet(img: ImageValue): string | undefined {
  const entries = Object.entries(img.variants ?? {})
    .map(([w, url]) => [Number(w), url] as const)
    .filter(([w, url]) => w > 0 && !!safeUrl(url))
    .sort((a, b) => a[0] - b[0]);
  if (entries.length < 2) return undefined;
  return entries.map(([w, url]) => `${url} ${w}w`).join(", ");
}
