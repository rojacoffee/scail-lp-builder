import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// A browser that has signed in to an account before gets a signed, HttpOnly
// cookie. Login throttling treats it as the owner's device (exempt from the
// per-account cap), which an attacker cannot forge or share the way an IP can be
// shared behind carrier NAT or an office network.
const NAME_SECURE = "__Host-lpb_device";
const NAME_PLAIN = "lpb_device";
const MAX_AGE_S = 90 * 24 * 60 * 60;

function sign(username: string, nonce: string): string {
  const secret = process.env.SECRET_KEY;
  if (!secret) throw new Error("SECRET_KEY missing");
  return createHmac("sha256", secret).update(`device|${username.trim().toLowerCase()}|${nonce}`).digest("base64url");
}

/** Values look like `user1:nonce.sig,user2:nonce.sig` (one browser may serve several accounts). */
function parse(raw: string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (raw ?? "").split(",").slice(0, 10)) {
    const i = part.lastIndexOf(":");
    if (i > 0) out.set(part.slice(0, i), part.slice(i + 1));
  }
  return out;
}

async function read(): Promise<Map<string, string>> {
  const store = await cookies();
  return parse(store.get(NAME_SECURE)?.value ?? store.get(NAME_PLAIN)?.value);
}

export async function isTrustedDevice(username: string): Promise<boolean> {
  const token = (await read()).get(username.trim().toLowerCase());
  if (!token) return false;
  const [nonce, sig] = token.split(".");
  if (!nonce || !sig) return false;
  const want = Buffer.from(sign(username, nonce));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

export async function markTrustedDevice(username: string, secure: boolean): Promise<void> {
  const u = username.trim().toLowerCase();
  const entries = await read();
  const nonce = randomBytes(12).toString("base64url");
  entries.delete(u);
  entries.set(u, `${nonce}.${sign(u, nonce)}`);
  const value = [...entries].slice(-10).map(([k, v]) => `${k}:${v}`).join(",");
  (await cookies()).set(secure ? NAME_SECURE : NAME_PLAIN, value, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: MAX_AGE_S });
}
