import { renderPublishedPage } from "@/lib/site";
import { readSubmission, submitLead } from "@/lib/leads";
import { ingestBatch } from "@/lib/analytics/ingest";
import { clientIp } from "@/lib/request-ip";
import { escapeHtml } from "@/lib/html";

// Reached only through proxy.ts rewrites from brand hosts ({brand}.scail.id).
export async function GET(_req: Request, ctx: RouteContext<"/site-render/[brand]/[[...path]]">) {
  const { brand, path } = await ctx.params;
  const segments = (path ?? []).map((s) => decodeURIComponent(s).toLowerCase());

  if (segments.length === 1 && segments[0] === "robots.txt") {
    return new Response(`User-agent: *\nAllow: /\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const { html, status } = await renderPublishedPage(brand.toLowerCase(), segments);
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // Cloudflare edge cache; publish purges it (PRD §6.4). Browsers revalidate.
      "Cache-Control": status === 200 ? "public, max-age=0, s-maxage=300, stale-while-revalidate=60" : "public, max-age=0, s-maxage=30",
    },
  });
}

// Lead form submissions: POST /lpb-lead on a brand host (PRD §7.5).
export async function POST(req: Request, ctx: RouteContext<"/site-render/[brand]/[[...path]]">) {
  const { brand, path } = await ctx.params;
  const route = (path ?? []).join("/");
  if (route === "lpb-e") {
    // Analytics beacon (sendBeacon posts text/plain to avoid a CORS preflight).
    const text = await req.text().catch(() => "");
    if (text.length > 32_000) return new Response(null, { status: 413 });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return new Response(null, { status: 400 });
    }
    const { status } = await ingestBatch(brand.toLowerCase(), req, body);
    return new Response(null, { status });
  }
  if (route !== "lpb-lead") return new Response("Not found", { status: 404 });

  const isJson = (req.headers.get("content-type") ?? "").includes("application/json");
  let body: FormData | Record<string, unknown>;
  try {
    body = isJson ? ((await req.json()) as Record<string, unknown>) : await req.formData();
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const result = await submitLead(brand.toLowerCase(), clientIp(req.headers), readSubmission(body), req.headers.get("user-agent"));

  if (isJson) {
    return Response.json(result.ok ? result : { ok: false, error: result.error }, { status: result.ok ? 200 : result.status });
  }
  // No-JavaScript fallback: follow the form's "after" setting or show a small page.
  if (result.ok && result.redirect) return Response.redirect(result.redirect, 303);
  const message = result.ok ? result.message : result.error;
  return new Response(
    `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${result.ok ? "Terkirim" : "Gagal"}</title><style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f8f9fa;color:#222}main{max-width:420px;padding:24px;text-align:center}a{color:#0b2540}</style></head><body><main><p>${escapeHtml(message)}</p><p><a href="javascript:history.back()">Kembali</a></p></main></body></html>`,
    { status: result.ok ? 200 : result.status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}
