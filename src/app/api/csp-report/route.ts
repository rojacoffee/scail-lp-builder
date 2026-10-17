import { prisma } from "@/lib/prisma";
import { readBodyLimited } from "@/lib/body";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request-ip";

// Receives CSP violation reports from the dashboard (report-uri, legacy format).
// Unauthenticated by nature, so: small bodies, rate limits, deduplicated rows,
// and a hard row cap so the table cannot be flooded.
const MAX_ROWS = 2000;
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

// Group pages like /app/editor/<id> under one path so ids do not multiply rows.
function docPath(uri: string): string {
  try {
    return new URL(uri).pathname.replace(/\/c[a-z0-9]{20,}/g, "/:id").slice(0, 200);
  } catch {
    return "";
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

  const directive = clip(report["effective-directive"] || report["violated-directive"], 80);
  const blocked = clip(report["blocked-uri"]);
  const path = docPath(clip(report["document-uri"], 500));
  const source = [clip(report["source-file"], 200), report["line-number"]].filter(Boolean).join(":");
  if (!directive) return new Response(null, { status: 400 });

  await ensureTable();
  await prisma.$executeRaw`
    INSERT INTO analytics.csp_reports (directive, blocked, doc_path, source)
    SELECT ${directive}, ${blocked}, ${path}, ${source}
    WHERE (SELECT count(*) FROM analytics.csp_reports) < ${MAX_ROWS}
    ON CONFLICT (directive, blocked, doc_path, source)
    DO UPDATE SET hits = analytics.csp_reports.hits + 1, last_seen = now()`;
  return empty;
}
