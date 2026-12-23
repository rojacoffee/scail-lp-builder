import { prisma } from "@/lib/prisma";
import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { PixelForm } from "@/components/brand/pixel-form";
import { CustomCodes } from "@/components/brand/custom-codes";
import { readCapiTokens } from "@/lib/capi";
import { TrackingOverview } from "@/components/brand/tracking-overview";
import { GoogleOci } from "@/components/brand/google-oci";
import { OCI_USERNAME, ociStats, ociUrl } from "@/lib/google-oci";
import { decryptSecret } from "@/lib/crypto";

export default async function TrackingPage({ params }: PageProps<"/app/b/[brandSlug]/tracking">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const [tracking, codes] = await Promise.all([
    prisma.trackingConfig.upsert({ where: { brandId: brand.id }, create: { brandId: brand.id }, update: {} }),
    prisma.customCode.findMany({ where: { brandId: brand.id, pageId: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
  ]);
  const ociPass = tracking.googleOciName && tracking.googleOciPassEnc ? decryptSecret(tracking.googleOciPassEnc) : null;
  const stats = ociPass ? await ociStats(brand.id) : { gclid: 0, iosOnly: 0, noId: 0 };
  return (
    <PageBody>
      <TrackingOverview brand={brand} />
      <section className="rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Pixel</h2>
        <p className="mb-5 text-sm text-muted-foreground">
          Dipasang otomatis di semua halaman {brand.name}. Event tombol (mis. AddToWishlist) dikirim ke semua Pixel di sini.
        </p>
        <PixelForm
          brandId={brand.id}
          initial={{
            metaPixelIds: tracking.metaPixelIds,
            tiktokPixelIds: tracking.tiktokPixelIds,
            ga4: tracking.ga4MeasurementId ?? "",
            clarity: tracking.clarityProjectId ?? "",
            capiPixels: Object.keys(readCapiTokens(tracking.metaCapiTokenEnc)),
            testEventCode: tracking.metaTestEventCode ?? "",
          }}
        />
      </section>
      <section className="rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Google Ads: Purchase dari Order WA</h2>
        <p className="mb-5 text-sm text-muted-foreground">
          Order WA yang sudah ditandai terbayar dikirim ke Google Ads sebagai konversi, kalau klik WA-nya berasal dari iklan Google (ada gclid).
          Pasang link di Google Ads → Goals → Conversions → Uploads → Schedules, sumber HTTPS, jadwal harian.
        </p>
        <GoogleOci
          brandId={brand.id}
          name={tracking.googleOciName ?? ""}
          feed={ociPass ? { url: ociUrl(brand.slug), username: OCI_USERNAME, password: ociPass } : null}
          stats={stats}
        />
      </section>
      <section className="rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Kode kustom</h2>
        <p className="mb-5 text-sm text-muted-foreground">
          Untuk script platform lain (Google Ads, Snap, chat widget, verifikasi domain). Berlaku di semua halaman brand ini, hanya di halaman yang live.
          Base code Meta Pixel dan TikTok Pixel tidak bisa ditaruh di sini supaya PageView tidak tercatat dua kali.
        </p>
        <CustomCodes
          brandId={brand.id}
          codes={codes.map((c) => ({ id: c.id, name: c.name, position: c.position, html: c.html, active: c.active }))}
        />
      </section>
    </PageBody>
  );
}
