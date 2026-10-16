import "server-only";
import { cookies, headers } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

// Over HTTPS (lp.scail.id via Cloudflare Tunnel) the cookie is `__Host-` +
// Secure: locked to the dashboard host with no Domain attribute, so brand
// subdomains running custom code can neither read nor overwrite it (PRD NFR-04).
// Plain-http Tailscale previews fall back to an unprefixed, non-Secure cookie.
const SECURE_NAME = "__Host-lpb_session";
const PLAIN_NAME = "lpb_session";

export async function isHttps(): Promise<boolean> {
  if (process.env.COOKIE_SECURE === "true") return true;
  const h = await headers();
  if (h.get("x-forwarded-proto") === "https") return true;
  return (h.get("cf-visitor") ?? "").includes('"https"');
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const IDLE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(expiresAt: Date, secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    expires: expiresAt,
    path: "/",
  };
}

export async function createSession(
  userId: string,
  opts?: { impersonatorId?: string },
): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      impersonatorId: opts?.impersonatorId ?? null,
      expiresAt,
      lastActiveAt: new Date(),
    },
  });

  const secure = await isHttps();
  const cookieStore = await cookies();
  cookieStore.set(secure ? SECURE_NAME : PLAIN_NAME, token, cookieOptions(expiresAt, secure));
}

export async function getSessionToken(): Promise<string | undefined> {
  const cookieStore = await cookies();
  // Never accept the plain cookie over HTTPS: it could have been planted from a brand subdomain.
  if (await isHttps()) return cookieStore.get(SECURE_NAME)?.value;
  return cookieStore.get(PLAIN_NAME)?.value;
}

export async function destroySession(): Promise<void> {
  const token = await getSessionToken();
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  const cookieStore = await cookies();
  cookieStore.delete(SECURE_NAME);
  cookieStore.delete(PLAIN_NAME);
}

/** End every session of a user, e.g. after a password reset or deactivation. */
export async function revokeAllSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}
