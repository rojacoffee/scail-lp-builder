import "server-only";
import { headers } from "next/headers";

/** Login URL to hand to clients, based on the host the admin is using. */
export async function loginUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? process.env.APP_HOST ?? "lp.scail.id";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("lp.") ? "https" : "http");
  return `${proto}://${host}/login`;
}
