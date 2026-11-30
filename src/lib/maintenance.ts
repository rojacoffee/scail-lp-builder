import "server-only";
import { prisma } from "@/lib/prisma";
import { ensureAnalytics } from "@/lib/analytics/store";
import { invalidateBrandCache } from "@/lib/site";
import { autoCheckSaasDomains, SAAS_POLL_MS } from "@/lib/domains";
import { pruneWaClicks } from "@/lib/wa-orders";

const DAY_MS = 24 * 60 * 60 * 1000;

const TRASH_DAYS = 30;

/** Pages in the trash for 30 days are deleted, unless an A/B test still refers to them. */
async function emptyTrash(): Promise<void> {
  const old = await prisma.page.findMany({
    where: {
      status: "ARCHIVED",
      trashedAt: { lt: new Date(Date.now() - TRASH_DAYS * DAY_MS) },
      controlOf: { none: {} },
      variants: { none: {} },
    },
    select: { id: true },
  });
  if (old.length) await prisma.page.deleteMany({ where: { id: { in: old.map((p) => p.id) } } });
}

/** Daily housekeeping: analytics partitions ahead of time, retention, trash. */
export async function startMaintenance(): Promise<void> {
  const run = () =>
    Promise.all([
      ensureAnalytics().catch((e) => console.error("analytics maintenance failed", e)),
      emptyTrash().catch((e) => console.error("trash cleanup failed", e)),
      pruneWaClicks().catch((e) => console.error("wa click cleanup failed", e)),
    ]);
  await run();
  setInterval(run, DAY_MS).unref?.();

  // Pending CNAME domains go live on their own once the brand's records resolve.
  const poll = () => autoCheckSaasDomains().catch((e) => console.error("domain auto-check failed", e));
  void poll();
  setInterval(poll, SAAS_POLL_MS).unref?.();

  // A new deploy may change rendered markup or the runtime URL: refresh edge copies.
  const brands = await prisma.brand.findMany({ where: { active: true }, select: { slug: true } }).catch(() => []);
  for (const b of brands) invalidateBrandCache(b.slug);
}
