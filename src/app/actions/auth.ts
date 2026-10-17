"use server";

import { z } from "zod";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, destroySession, getSessionToken, hashToken, isHttps } from "@/lib/session";
import { getCurrentUser } from "@/lib/auth";
import { loginRateLimit, loginSucceeded, rateLimit } from "@/lib/rate-limit";
import { isTrustedDevice, markTrustedDevice } from "@/lib/trusted-device";
import { clientIp } from "@/lib/request-ip";
import { writeAuditLog } from "@/lib/audit";

export type FormState = { error?: string; ok?: string } | undefined;

const LoginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(200),
  next: z.string().optional(),
});

// Precomputed hash so unknown usernames cost the same time as wrong passwords.
const DUMMY_HASH = "scrypt$16384$00000000000000000000000000000000$" + "0".repeat(128);

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = LoginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) return { error: "Username atau password tidak valid." };
  const { username, password, next } = parsed.data;

  const ip = clientIp(await headers());
  const user = await prisma.user.findUnique({ where: { username } });
  // A browser that signed in to this account before carries a signed device cookie.
  const rl = loginRateLimit(ip, username, await isTrustedDevice(user));
  if (!rl.ok) {
    await writeAuditLog({ action: "login.rate_limited", targetType: "user", targetId: username, meta: { ip } });
    return { error: `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(rl.retryAfterMs / 60_000)} menit.` };
  }

  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.active) {
    // The attempt stays counted: it was reserved by loginRateLimit.
    await writeAuditLog({ userId: user?.id, action: "login.failed", targetType: "user", targetId: username, meta: { ip } });
    return { error: "Username atau password salah." };
  }

  loginSucceeded(rl, ip, username);
  await markTrustedDevice(user, await isHttps());
  await createSession(user.id);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await writeAuditLog({ userId: user.id, action: "login", targetType: "user", targetId: user.id, meta: { ip } });

  if (user.mustChangePassword) redirect("/app/akun/password");
  redirect(next && next.startsWith("/app") && !next.startsWith("//") ? next : "/app");
}

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  await destroySession();
  if (user) await writeAuditLog({ userId: user.id, action: "logout" });
  redirect("/login");
}

const PasswordSchema = z
  .object({
    current: z.string().min(1, "Password lama wajib diisi."),
    password: z.string().min(10, "Password baru minimal 10 karakter.").max(200),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Konfirmasi password tidak sama.", path: ["confirm"] });

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const parsed = PasswordSchema.safeParse({
    current: formData.get("current"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };

  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  // A stolen session must not become a way to guess the account password.
  if (!rateLimit(`pw-change:${user.id}`, 5, 15 * 60_000).ok) return { error: "Terlalu banyak percobaan. Coba lagi dalam 15 menit." };
  if (!(await verifyPassword(parsed.data.current, row.passwordHash))) return { error: "Password lama salah." };
  if (parsed.data.current === parsed.data.password) return { error: "Password baru harus berbeda dari yang lama." };

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.password), mustChangePassword: false },
  });
  // Sign out other devices; keep this session.
  const token = await getSessionToken();
  await prisma.session.deleteMany({ where: { userId: user.id, NOT: { tokenHash: hashToken(token ?? "") } } });
  await writeAuditLog({ userId: user.id, action: "user.password_changed", targetType: "user", targetId: user.id });
  redirect("/app");
}
