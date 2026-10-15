import "server-only";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

const SECURE_COOKIES = process.env.COOKIE_SECURE !== "false";

// `__Host-` locks the cookie to lp.scail.id: no Domain attribute, so brand
// subdomains running custom code can neither read nor overwrite it (PRD NFR-04).
// The prefix requires Secure, so plain-http local dev uses an unprefixed name.
export const SESSION_COOKIE = SECURE_COOKIES ? "__Host-lpb_session" : "lpb_session";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const IDLE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: SECURE_COOKIES,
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

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export async function getSessionToken(): Promise<string | undefined> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE)?.value;
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  cookieStore.delete(SESSION_COOKIE);
}

/** End every session of a user, e.g. after a password reset or deactivation. */
export async function revokeAllSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}
