import { NextResponse, type NextRequest } from "next/server";
import { resolveHost } from "@/lib/hosts";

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
    return NextResponse.next();
  }

  // Brand and custom hosts: never expose dashboard or API routes here.
  if (pathname.startsWith("/app") || pathname.startsWith("/api") || pathname.startsWith("/login") || pathname.startsWith("/site-render")) {
    return new NextResponse("Not found", { status: 404 });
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
