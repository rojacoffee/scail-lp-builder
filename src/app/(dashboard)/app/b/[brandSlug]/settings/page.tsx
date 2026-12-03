import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { BrandWaForm } from "@/components/brand/brand-wa-form";
import { PlaybookForm } from "@/components/brand/playbook-form";
import { LeadGuardForm } from "@/components/brand/lead-guard-form";
import { ScalevKeyForm } from "@/components/brand/scalev-key-form";
import { readBrandScalev } from "@/lib/scalev";
import { WebhookManager } from "@/components/brand/webhooks";
import { prisma } from "@/lib/prisma";
import { readGuard } from "@/lib/lead-guard";
import { MAX_WEBHOOKS } from "@/lib/webhooks";

export default async function BrandSettingsPage({ params }: PageProps<"/app/b/[brandSlug]/settings">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
  const guard = readGuard(brand.leadGuard);
  const hooks = await prisma.webhook.findMany({
    where: { brandId: brand.id },
    orderBy: { createdAt: "asc" },
    include: { deliveries: { orderBy: { id: "desc" }, take: 5 } },
  });
  const fmt = (d: Date) => d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  return (
    <PageBody>
      <div>
        <h1 className="text-lg font-semibold text-ink">Pengaturan brand</h1>
        <p className="text-sm text-muted-foreground">Pengaturan yang berlaku untuk semua halaman {brand.name}.</p>
      </div>
      <section className="max-w-xl rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Nomor WhatsApp default</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Dipakai tombol &quot;Chat WhatsApp&quot; yang nomornya dikosongkan dan form lead yang lanjut ke WhatsApp. Ganti di sini kalau nomor CS berubah, semua
          halaman ikut tanpa publish ulang. Tombol yang punya nomor sendiri tidak berubah.
        </p>
        <BrandWaForm brandId={brand.id} initial={brand.defaultWaNumber ?? ""} />
      </section>
      <section className="max-w-2xl rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Strategi brand (untuk AI optimizer)</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Tulis cara brand ini beriklan: tujuan kampanye, event yang jadi patokan, ke mana pembeli diarahkan, gaya halaman. AI memakai ini sebagai acuan dan tidak
          akan menganggapnya kesalahan, tapi tetap memberi tahu kalau data tidak mendukung.
        </p>
        <PlaybookForm brandId={brand.id} initial={brand.playbook ?? ""} />
      </section>
      <section id="scalev" className="max-w-2xl scroll-mt-4 rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Koneksi Scalev</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Halaman bisa dikirim ke Scalev langsung dari editor (tombol &quot;Kirim ke Scalev&quot;), lengkap dengan form order, ongkir, dan pilihan pembayaran dari
          toko Scalev.
        </p>
        <ScalevKeyForm brandId={brand.id} hint={readBrandScalev(brand.scalev).keyHint ?? null} />
      </section>
      <section id="anti-spam" className="max-w-2xl scroll-mt-4 rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Anti spam form</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Lead yang mencurigakan tidak dibuang, tapi masuk ke status <b>Ditahan</b> di tab Lead: tidak dikirim email, webhook, atau event Lead ke Meta. Kalau
          ternyata asli, klik &quot;Loloskan&quot; di detail lead.
        </p>
        <LeadGuardForm
          brandId={brand.id}
          initial={{ enabled: guard.enabled, minNameLen: guard.minNameLen, perPhonePerHour: guard.perPhonePerHour, perIpPerHour: guard.perIpPerHour, minFillSeconds: guard.minFillSeconds, blockedPhones: guard.blockedPhones }}
          blockedSenders={guard.blockedIpHashes.length}
        />
      </section>
      <section id="webhook" className="max-w-2xl scroll-mt-4 rounded-xl border bg-card p-5 md:p-6">
        <h2 className="font-semibold text-ink">Webhook (kirim lead ke tool lain)</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Setiap lead baru dikirim sebagai JSON ke link ini: Google Sheets, Zapier, Make, atau tool follow up WhatsApp. Setiap kiriman ditandatangani
          (header <code className="font-mono text-xs">X-Scail-Signature</code>, HMAC-SHA256 dari <code className="font-mono text-xs">waktu.isi</code>) supaya penerima bisa memastikan
          kirimannya asli.
        </p>
        <WebhookManager
          brandId={brand.id}
          max={MAX_WEBHOOKS}
          hooks={hooks.map((h) => ({
            id: h.id,
            url: h.url,
            events: h.events,
            active: h.active,
            deliveries: h.deliveries.map((d) => ({ id: String(d.id), event: d.event, ok: d.ok, status: d.status, error: d.error, attempts: d.attempts, at: fmt(d.createdAt) })),
          }))}
        />
      </section>
    </PageBody>
  );
}
