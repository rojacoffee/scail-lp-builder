import { prisma } from "@/lib/prisma";
import { readBodyLimited } from "@/lib/body";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-ip";
import { resolveHost } from "@/lib/hosts";

// Receives CSP violation reports from the dashboard (report-uri, legacy format).
// Unauthenticated by nature, so: small bodies, rate limits, deduplicated rows,
// a hard row cap, and rows expire by age (first_seen, which repeat hits do not
// refresh), so forged reports cannot hold the table full for good.
// The client IP comes from cf-connecting-ip, which only Cloudflare can set: the
// app listens on localhost behind the tunnel (see request-ip.ts).
const MAX_ROWS = 2000;
const KEEP_DAYS = 14;
const BLOCKED_KEYWORDS = new Set(["inline", "eval", "wasm-eval", "data", "blob", "self", "trusted-types-policy", "trusted-types-sink"]);
const DIRECTIVES = new Set([
  "default-src", "script-src", "script-src-elem", "script-src-attr", "style-src", "style-src-elem", "style-src-attr",
  "img-src", "font-src", "connect-src", "media-src", "frame-src", "worker-src", "child-src", "manifest-src",
  "object-src", "base-uri", "form-action", "frame-ancestors",
]);
let prunedAt = 0;
const clip = (v: unknown, n = 300) => (typeof v === "string" ? v.slice(0, n) : "");

let ready: Promise<unknown> | null = null;
function ensureTable() {
  ready ??= prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS analytics.csp_reports (
      directive text NOT NULL,
      blocked text NOT NULL,
      doc_path text NOT NULL,
      source text NOT NULL,
      hits integer NOT NULL DEFAULT 1,
      first_seen timestamptz NOT NULL DEFAULT now(),
      last_seen timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (directive, blocked, doc_path, source)
    )`).catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

// Dashboard pages only; /app/editor/<id> and the like collapse to one path.
function docPath(uri: string): string | null {
  try {
    const url = new URL(uri);
    if (resolveHost(url.host).kind !== "app") return null;
    return url.pathname.replace(/\/c[a-z0-9]{20,}/g, "/:id").slice(0, 200);
  } catch {
    return null;
  }
}

// A CSP keyword or a URL reduced to origin + path; anything else is not a real report.
function blockedValue(raw: string): string | null {
  if (BLOCKED_KEYWORDS.has(raw)) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:" && url.protocol !== "wss:") return null;
    return `${url.origin}${url.pathname}`.slice(0, 300);
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const empty = new Response(null, { status: 204 });
  if (!rateLimit(`csp:${clientIp(req.headers)}`, 60, 60_000).ok) return empty;
  if (!rateLimit("csp:all", 600, 60_000).ok) return empty;
  const body = await readBodyLimited(req, 16_384);
  if ("error" in body) return new Response(null, { status: body.error });

  let report: Record<string, unknown> | undefined;
  try {
    report = (JSON.parse(body.text) as { "csp-report"?: Record<string, unknown> })["csp-report"];
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!report || typeof report !== "object") return new Response(null, { status: 400 });

  // Older browsers send the whole violated policy text; its first word is the directive.
  const directive = clip(report["effective-directive"] || report["violated-directive"], 80).split(" ")[0];
  const blocked = blockedValue(clip(report["blocked-uri"], 500));
  const path = docPath(clip(report["document-uri"], 500));
  const sourceFile = report["source-file"] ? blockedValue(clip(report["source-file"], 500)) : "";
  const line = Number(report["line-number"]);
  const source = sourceFile && Number.isInteger(line) && line > 0 && line < 1e6 ? `${sourceFile}:${line}` : sourceFile ?? "";
  if (!DIRECTIVES.has(directive) || blocked === null || path === null) return new Response(null, { status: 400 });

  await ensureTable();
  if (Date.now() - prunedAt > 60 * 60_000) {
    prunedAt = Date.now();
    await prisma.$executeRaw`DELETE FROM analytics.csp_reports WHERE first_seen < now() - make_interval(days => ${KEEP_DAYS})`;
  }
  await prisma.$executeRaw`
    INSERT INTO analytics.csp_reports (directive, blocked, doc_path, source)
    SELECT ${directive}, ${blocked}, ${path}, ${source}
    WHERE (SELECT count(*) FROM analytics.csp_reports) < ${MAX_ROWS}
    ON CONFLICT (directive, blocked, doc_path, source)
    DO UPDATE SET hits = analytics.csp_reports.hits + 1, last_seen = now()`;
  return empty;
}
