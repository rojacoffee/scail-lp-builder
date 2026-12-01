import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { hashPassword } from "@/lib/password";
import { isHttps } from "@/lib/session";

// CS links: a brand's CS team marks WhatsApp orders paid at
// https://<app>/cs/<token> without an LP builder account. The token is the
// address, a 6-digit PIN unlocks it for 12 hours on that device (signed
// cookie). Changing the PIN or revoking the link ends every open session.

const SESSION_MS = 12 * 3600_000;
const COOKIE = "lpb_cs";

export const csTokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export function newPin(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export async function createCsLink(brandId: string, label: string): Promise<{ id: string; token: string; pin: string }> {
  const token = randomBytes(18).toString("base64url");
  const pin = newPin();
  const link = await prisma.csLink.create({
    data: { brandId, label: label.slice(0, 60) || "CS", tokenEnc: encryptSecret(token), tokenHash: csTokenHash(token), pinHash: await hashPassword(pin) },
  });
  return { id: link.id, token, pin };
}

export function csLinkToken(tokenEnc: string): string | null {
  return decryptSecret(tokenEnc);
}

export async function csLinkByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const link = await prisma.csLink.findUnique({ where: { tokenHash: csTokenHash(token) }, include: { brand: { select: { id: true, name: true, active: true } } } });
  return link && link.active && link.brand.active ? link : null;
}

// The PIN hash is part of what is signed, so a new PIN invalidates old sessions.
function sign(linkId: string, exp: number, name: string, pinHash: string): string {
  return createHmac("sha256", `cs:${process.env.SECRET_KEY ?? ""}`).update(`${linkId}.${exp}.${name}.${pinHash}`).digest("base64url").slice(0, 32);
}

export async function startCsSession(link: { id: string; pinHash: string }, token: string, name: string) {
  const exp = Date.now() + SESSION_MS;
  const n = Buffer.from(name.slice(0, 40)).toString("base64url");
  const store = await cookies();
  store.set(COOKIE, `${link.id}.${exp}.${n}.${sign(link.id, exp, n, link.pinHash)}`, {
    httpOnly: true,
    secure: await isHttps(),
    sameSite: "lax",
    path: `/cs/${token}`,
    expires: new Date(exp),
  });
}

/** The unlocked CS link for this token and request, or null. */
export async function csSession(token: string): Promise<{ link: NonNullable<Awaited<ReturnType<typeof csLinkByToken>>>; name: string } | null> {
  const link = await csLinkByToken(token);
  if (!link) return null;
  const raw = (await cookies()).get(COOKIE)?.value ?? "";
  const [id, expRaw, n, sig] = raw.split(".");
  const exp = Number(expRaw);
  if (id !== link.id || !Number.isFinite(exp) || exp < Date.now() || !sig) return null;
  const want = Buffer.from(sign(id, exp, n ?? "", link.pinHash));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return { link, name: Buffer.from(n ?? "", "base64url").toString("utf8") };
}

export async function endCsSession(token: string) {
  (await cookies()).delete({ name: COOKIE, path: `/cs/${token}` });
}
