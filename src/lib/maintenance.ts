import "server-only";
import { prisma } from "@/lib/prisma";
import { ensureAnalytics } from "@/lib/analytics/store";
import { invalidateBrandCache } from "@/lib/site";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Daily housekeeping: analytics partitions ahead of time, retention. */
export async function startMaintenance(): Promise<void> {
  const run = () => ensureAnalytics().catch((e) => console.error("analytics maintenance failed", e));
  await run();
  setInterval(run, DAY_MS).unref?.();

  // A new deploy may change rendered markup or the runtime URL: refresh edge copies.
  const brands = await prisma.brand.findMany({ where: { active: true }, select: { slug: true } }).catch(() => []);
  for (const b of brands) invalidateBrandCache(b.slug);
}
