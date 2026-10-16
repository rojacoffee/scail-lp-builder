import { requireBrandBySlug } from "@/lib/auth";
import { PageBody } from "@/components/page-header";
import { BrandWaForm } from "@/components/brand/brand-wa-form";
import { PlaybookForm } from "@/components/brand/playbook-form";

export default async function BrandSettingsPage({ params }: PageProps<"/app/b/[brandSlug]/settings">) {
  const { brandSlug } = await params;
  const { brand } = await requireBrandBySlug(brandSlug);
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
    </PageBody>
  );
}
