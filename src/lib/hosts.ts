// Host → site resolution shared by proxy.ts and server code. Keep this module
// free of server-only imports: proxy runs it before any route renders.

export const RESERVED_SLUGS = new Set([
  "www",
  "lp",
  "app",
  "api",
  "admin",
  "mail",
  "cdn",
  "assets",
  "origin",
  "static",
  "status",
  "connect",
  "localhost",
  // Metscail (Meta ads desk) lives at brand.scail.id via the same tunnel.
  "brand",
]);

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

export type HostTarget =
  | { kind: "app" }
  | { kind: "brand"; brandSlug: string }
  | { kind: "custom"; hostname: string };

function env(name: string, fallback: string): string {
  return (process.env[name] || fallback).toLowerCase();
}

export function resolveHost(rawHost: string | null): HostTarget {
  const host = (rawHost ?? "").split(":")[0].toLowerCase();
  const appHost = env("APP_HOST", "lp.scail.id");
  // EXTRA_ROOT_DOMAINS lets previews use e.g. {brand}.localhost or {brand}.<ip>.nip.io.
  const roots = [env("ROOT_DOMAIN", "scail.id"), ...(process.env.EXTRA_ROOT_DOMAINS ?? "").split(",")]
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);

  if (!host || host === appHost || roots.includes(host) || host === "127.0.0.1" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    // Bare IPs (Tailscale review) and localhost reach the dashboard.
    return { kind: "app" };
  }

  for (const root of roots) {
    if (host.endsWith(`.${root}`)) {
      const sub = host.slice(0, -(root.length + 1));
      if (!sub.includes(".") && SLUG_PATTERN.test(sub) && !RESERVED_SLUGS.has(sub)) {
        return { kind: "brand", brandSlug: sub };
      }
      return { kind: "app" };
    }
  }

  return { kind: "custom", hostname: host };
}

/**
 * Public URL of a brand page on its default subdomain. PUBLIC_PAGE_BASE is a
 * template such as "https://{brand}.scail.id" (default) or, for Tailscale
 * previews, "http://{brand}.100.100.201.106.nip.io:4005".
 */
export function brandPageUrl(brandSlug: string, pageSlug: string | null): string {
  const template = process.env.PUBLIC_PAGE_BASE || `https://{brand}.${process.env.ROOT_DOMAIN || "scail.id"}`;
  const base = template.replace("{brand}", brandSlug).replace(/\/$/, "");
  return pageSlug ? `${base}/${pageSlug}` : `${base}/`;
}
