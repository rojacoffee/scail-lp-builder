import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { normalizeHostname } from "@/lib/domains";
import { proxy } from "@/proxy";

describe("www follows the apex", () => {
  it("asks for the apex instead of a www hostname", () => {
    expect(normalizeHostname("www.nierastudio.id")).toEqual({ error: "Tambahkan nierastudio.id saja. Versi www otomatis diarahkan ke sana." });
    expect(normalizeHostname("nierastudio.id")).toEqual({ hostname: "nierastudio.id", zoneName: "nierastudio.id" });
  });
  it("redirects www.<custom domain> to the apex, keeping path and query", () => {
    const res = proxy(new NextRequest("http://localhost:4005/order-niera?utm_source=ig", { headers: { host: "www.nierastudio.id" } }));
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://nierastudio.id/order-niera?utm_source=ig");
  });
  it("sends plain http on a custom domain to https", () => {
    const http = proxy(new NextRequest("http://localhost:4005/order-niera", { headers: { host: "nierastudio.id", "x-forwarded-proto": "http" } }));
    expect(http.status).toBe(301);
    expect(http.headers.get("location")).toBe("https://nierastudio.id/order-niera");
    const https = proxy(new NextRequest("http://localhost:4005/order-niera", { headers: { host: "nierastudio.id", "x-forwarded-proto": "https" } }));
    expect(https.status).not.toBe(301);
  });
});
