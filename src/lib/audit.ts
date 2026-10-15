import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export async function writeAuditLog(entry: {
  userId?: string | null;
  brandId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  meta?: Prisma.InputJsonValue;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: entry.userId ?? null,
        brandId: entry.brandId ?? null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        meta: entry.meta ?? {},
      },
    });
  } catch (err) {
    // Audit failures must never break the user-facing action.
    console.error("audit log write failed", entry.action, err);
  }
}
