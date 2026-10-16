// Readiness of every page's tracking in one table (server component).
import Link from "next/link";
import { CircleAlert, CircleCheck, CircleDashed } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { clickInventory } from "@/lib/page-data";
import type { PageData } from "@/blocks/render";

export async function TrackingOverview({ brand }: { brand: { id: string; slug: string; defaultWaNumber: string | null } }) {
  const [pages, tracking] = await Promise.all([
    prisma.page.findMany({
      where: { brandId: brand.id, status: { not: "ARCHIVED" } },
      orderBy: { createdAt: "desc" },
      include: { publishedVersion: { select: { data: true } } },
    }),
    prisma.trackingConfig.findUnique({ where: { brandId: brand.id } }),
  ]);
  const meta = tracking?.metaPixelIds ?? [];
  const tiktok = tracking?.tiktokPixelIds ?? [];
  const hasPixel = meta.length + tiktok.length > 0;

  const rows = pages.map((p) => {
    const live = p.status === "PUBLISHED" && !!p.publishedVersion;
    // Live pages are judged on what visitors actually get.
    const data = (live ? p.publishedVersion!.data : p.draftData) as unknown as PageData;
    const inv = clickInventory(data, hasPixel, brand.defaultWaNumber);
    const noLink = inv.filter((r) => r.problems.includes("Belum ada tujuan klik")).length;
    const noEvent = inv.filter((r) => r.problems.some((x) => x.includes("event pixel"))).length;
    const forms = inv.filter((r) => r.blockType === "LeadForm");
    const pixelCount = p.pixelOverride.length ? p.pixelOverride.length : meta.length + tiktok.length;
    const ready = live && hasPixel && pixelCount > 0 && noLink === 0 && noEvent === 0 && inv.length > 0;
    return { p, live, inv, noLink, noEvent, forms, pixelCount, ready };
  });

  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="p-5 pb-3">
        <h2 className="font-semibold text-ink">Status tracking semua halaman</h2>
        <p className="text-sm text-muted-foreground">
          Cek sebelum memasang iklan. Halaman live dinilai dari versi yang sedang tayang; halaman belum live dinilai dari draft-nya.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Halaman</th>
              <th className="px-4 py-2 font-medium">Pixel</th>
              <th className="px-4 py-2 text-right font-medium">Tombol</th>
              <th className="px-4 py-2 text-right font-medium">Tanpa link</th>
              <th className="px-4 py-2 text-right font-medium">Tanpa event</th>
              <th className="px-4 py-2 font-medium">Form</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(({ p, live, inv, noLink, noEvent, forms, pixelCount, ready }) => (
              <tr key={p.id} className="align-middle">
                <td className="px-4 py-2.5">
                  <div className="font-medium text-ink">{p.title}</div>
                  <div className="text-xs text-muted-foreground">/{p.slug}</div>
                </td>
                <td className="px-4 py-2.5 text-xs">
                  {pixelCount ? (
                    <span className="text-ink">
                      {p.pixelOverride.length ? `${pixelCount} terpilih` : [meta.length ? `Meta ${meta.length}` : "", tiktok.length ? `TikTok ${tiktok.length}` : ""].filter(Boolean).join(" · ")}
                    </span>
                  ) : (
                    <span className="text-destructive">Belum ada</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{inv.length - forms.length}</td>
                <td className={`px-4 py-2.5 text-right tabular-nums ${noLink ? "font-medium text-destructive" : ""}`}>{noLink}</td>
                <td className={`px-4 py-2.5 text-right tabular-nums ${noEvent ? "font-medium text-destructive" : ""}`}>{noEvent}</td>
                <td className="px-4 py-2.5 text-xs">
                  {forms.length ? forms.map((f) => (f.meta ? `event ${f.meta}` : "tanpa event")).join(", ") : <span className="text-muted-foreground">–</span>}
                </td>
                <td className="px-4 py-2.5">
                  {!live ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <CircleDashed className="size-3.5" /> Belum live
                    </span>
                  ) : ready ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-ink">
                      <CircleCheck className="size-3.5 text-success" /> Siap
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-ink">
                      <CircleAlert className="size-3.5 text-warning" /> Belum siap
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  <Link href={`/app/b/${brand.slug}/pages/${p.id}${ready ? "#link-iklan" : ""}`} className="text-sm text-ink underline">
                    {ready ? "Buat link iklan" : "Lihat detail"}
                  </Link>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">
                  Belum ada halaman.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
