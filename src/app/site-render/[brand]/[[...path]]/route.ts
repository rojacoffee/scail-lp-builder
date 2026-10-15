import { renderPublishedPage } from "@/lib/site";

// Reached only through proxy.ts rewrites from brand hosts ({brand}.scail.id).
export async function GET(req: Request, ctx: RouteContext<"/site-render/[brand]/[[...path]]">) {
  const { brand, path } = await ctx.params;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const proto = req.headers.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  const segments = (path ?? []).map((s) => decodeURIComponent(s).toLowerCase());

  if (segments.length === 1 && segments[0] === "robots.txt") {
    return new Response(`User-agent: *\nAllow: /\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const { html, status } = await renderPublishedPage(brand.toLowerCase(), segments, `${proto}://${host}`);
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // Cloudflare edge cache; publish purges it (PRD §6.4). Browsers revalidate.
      "Cache-Control": status === 200 ? "public, max-age=0, s-maxage=300, stale-while-revalidate=60" : "public, max-age=0, s-maxage=30",
    },
  });
}
