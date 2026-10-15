import "server-only";
import { NextResponse } from "next/server";

// CSRF defence for cookie-authenticated mutating route handlers. Server Actions
// are already Origin-checked by Next (serverActions.allowedOrigins in next.config).
const ALLOWED_HOSTS = new Set(["lp.scail.id", "localhost:4005", "127.0.0.1:4005", "100.100.201.106:4005"]);

export function csrfCheck(request: Request): NextResponse | null {
  const source = request.headers.get("origin") ?? request.headers.get("referer");
  try {
    if (source && ALLOWED_HOSTS.has(new URL(source).host)) return null;
  } catch {}
  return NextResponse.json({ error: "Origin tidak valid" }, { status: 403 });
}
