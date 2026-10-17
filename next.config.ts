import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Review builds must not overwrite the running production build.
  distDir: process.env.LPB_PREVIEW_BUILD === "1" ? ".next-preview" : ".next",
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The dashboard must never be framed; published pages may be (e.g. previews).
      { source: "/(app|login)(.*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
    ];
  },
  experimental: {
    // Bodies buffered by proxy.ts: drafts and server actions fit well under this.
    proxyClientMaxBodySize: "5mb",
    serverActions: {
      allowedOrigins: ["lp.scail.id", "localhost:4005", "100.100.201.106:4005"],
      bodySizeLimit: "4mb",
    },
  },
};

export default nextConfig;
