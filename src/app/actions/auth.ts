"use server";

import { z } from "zod";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, destroySession, getSessionToken, hashToken } from "@/lib/session";
import { getCurrentUser } from "@/lib/auth";
import { loginRateLimit, loginSucceeded } from "@/lib/rate-limit";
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
  // IPs this account signed in from in the last 30 days (from the audit log, so it survives restarts).
  const knownIp = !!(await prisma.auditLog.findFirst({
    where: { action: "login", user: { username }, createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60_000) }, meta: { path: ["ip"], equals: ip } },
    select: { id: true },
  }));
  const rl = loginRateLimit(ip, username, knownIp);
  if (!rl.ok) {
    await writeAuditLog({ action: "login.rate_limited", targetType: "user", targetId: username, meta: { ip } });
    return { error: `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(rl.retryAfterMs / 60_000)} menit.` };
  }

  const user = await prisma.user.findUnique({ where: { username } });
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.active) {
    // The attempt stays counted: it was reserved by loginRateLimit.
    await writeAuditLog({ userId: user?.id, action: "login.failed", targetType: "user", targetId: username, meta: { ip } });
    return { error: "Username atau password salah." };
  }

  loginSucceeded(rl, ip, username);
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
