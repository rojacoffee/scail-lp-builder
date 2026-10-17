import { NextResponse, type NextRequest } from "next/server";
import { resolveHost } from "@/lib/hosts";
import { CSP_HEADER, dashboardCsp } from "@/lib/csp";

// Next 16 renamed Middleware to Proxy. One app serves two kinds of hosts:
//   lp.scail.id (and localhost / Tailscale IP)  → dashboard + editor
//   {brand}.scail.id / custom domains            → published landing pages
// Brand hosts are rewritten to the internal /site-render tree. The session check
// here is cookie-presence only; the authoritative check happens in the layouts.
const SESSION_COOKIES = ["__Host-lpb_session", "lpb_session"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // The Next image optimizer is unused (pages ship pre-built WebP); keep its decoder unreachable.
  if (pathname.startsWith("/_next/image")) return new NextResponse("Not found", { status: 404 });
  const target = resolveHost(request.headers.get("host"));

  if (target.kind === "app") {
    // The render tree is only reachable through a brand host.
    if (pathname.startsWith("/site-render")) {
      return new NextResponse("Not found", { status: 404 });
    }
    const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
    if (pathname.startsWith("/app") && !hasSession) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (pathname.startsWith("/api")) return NextResponse.next();
    // Next reads the nonce from the request's CSP header and stamps it on its own scripts.
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    const csp = dashboardCsp(nonce, process.env.NODE_ENV === "development");
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(CSP_HEADER, csp);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set(CSP_HEADER, csp);
    return response;
  }

  // Brand and custom hosts: never expose dashboard or API routes here.
  if (pathname.startsWith("/app") || pathname.startsWith("/api") || pathname.startsWith("/login") || pathname.startsWith("/site-render")) {
    return new NextResponse("Not found", { status: 404 });
  }

  // Custom domains: www.<domain> goes to the apex, and plain http to https. The
  // zones live in the brand's own Cloudflare zone, where our token cannot turn on
  // "Always Use HTTPS", so the redirect happens here (Cloudflare sets the proto header).
  if (target.kind === "custom") {
    const www = target.hostname.startsWith("www.");
    if (www || request.headers.get("x-forwarded-proto") === "http") {
      const url = request.nextUrl.clone();
      url.protocol = "https:";
      url.host = www ? target.hostname.slice(4) : target.hostname;
      url.port = "";
      return NextResponse.redirect(url, 301);
    }
  }

  // Custom domains (PRD §4.8) pass the hostname; the route resolves it to a brand.
  const site = target.kind === "custom" ? target.hostname : target.brandSlug;
  const url = request.nextUrl.clone();
  url.pathname = `/site-render/${site}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // The upload route skips the proxy: the proxy buffers request bodies (capped by
  // proxyClientMaxBodySize), and images may be up to 15 MB. The route does its own
  // auth, CSRF and size checks, and session cookies are host-only to lp.scail.id.
  matcher: ["/((?!_next/static|lpb/|lpb-media/|api/brands/[^/]+/assets$).*)"],
};
