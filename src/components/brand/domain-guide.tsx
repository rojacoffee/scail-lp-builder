// Step-by-step guide shown on the Domain tab, one per connection mode.
import type { ReactNode } from "react";

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{n}</span>
      <div className="min-w-0 space-y-1 pt-0.5">
        <div className="font-medium text-ink">{title}</div>
        <div className="text-sm text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

const REGISTRARS = [
  ["Niagahoster / Hostinger", "Domain → pilih domain → DNS / Nameservers → Ganti nameserver"],
  ["Rumahweb", "Clientzone → Domain → Kelola → Nameservers → Gunakan nameserver kustom"],
  ["IDCloudHost", "Domain Saya → pilih domain → Nameserver → Ubah"],
  ["Domainesia", "Domain → Kelola Domain → Nameserver → Gunakan nameserver lain"],
  ["Jagoan Hosting / Exabytes / lainnya", "Cari menu Nameserver atau DNS di halaman kelola domain"],
] as const;

export function DomainGuide({ mode }: { mode: "ns" | "cname" }) {
  if (mode === "cname") {
    return (
      <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
        <p className="text-sm font-medium text-ink">Panduan mode CNAME (khusus subdomain, DNS tetap di provider lama)</p>
        <ol className="space-y-4">
          <Step n={1} title="Tentukan subdomain">
            Misalnya <span className="font-mono">promo.nierastudio.id</span> atau <span className="font-mono">www.nierastudio.id</span>. Domain utama dan email
            tidak berubah sama sekali.
          </Step>
          <Step n={2} title="Masukkan subdomain di form ini">
            Sistem menampilkan dua record: satu <span className="font-mono">CNAME</span> ke <span className="font-mono">connect.scail.id</span> dan satu{" "}
            <span className="font-mono">TXT</span> sebagai bukti kepemilikan.
          </Step>
          <Step n={3} title="Tambahkan kedua record di DNS domain kamu">
            Buka panel DNS tempat domain dikelola, tambah record sesuai tabel. Kalau DNS-nya di Cloudflare, set CNAME ke DNS only (awan abu-abu).
          </Step>
          <Step n={4} title="Klik Cek status">Biasanya aktif dalam beberapa menit. SSL (https) terpasang otomatis.</Step>
        </ol>
      </div>
    );
  }
  return (
    <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
      <p className="text-sm font-medium text-ink">Panduan mode nameserver (domain utama atau subdomain)</p>
      <ol className="space-y-4">
        <Step n={1} title="Masukkan domain yang mau dipakai">
          Bisa domain utama (<span className="font-mono">nierastudio.id</span>) atau subdomain (<span className="font-mono">promo.nierastudio.id</span>). Untuk
          subdomain pun, yang diganti tetap nameserver domain utamanya.
        </Step>
        <Step n={2} title="Cek record DNS lama">
          Cloudflare menyalin record yang sekarang ada (website, email/MX, verifikasi). Pastikan email dan layanan lain tercantum, karena setelah nameserver
          diganti, record inilah yang dipakai. Centang konfirmasi lalu lanjut.
        </Step>
        <Step n={3} title="Ganti nameserver di registrar">
          Masuk ke tempat kamu membeli domain, ganti <strong>semua</strong> nameserver menjadi dua nameserver Cloudflare yang ditampilkan. Hapus nameserver lama,
          jangan dicampur.
          <ul className="mt-2 space-y-1">
            {REGISTRARS.map(([name, path]) => (
              <li key={name}>
                <span className="font-medium text-ink">{name}</span>: {path}
              </li>
            ))}
          </ul>
        </Step>
        <Step n={4} title="Tunggu lalu klik Cek status">
          Biasanya 5 menit sampai beberapa jam, paling lama 24 jam. Setelah aktif, SSL (https) terpasang otomatis dan semua halaman bisa dibuka di domain ini
          dengan link yang sama, mis. <span className="font-mono">nierastudio.id/order-niera</span>.
        </Step>
        <Step n={5} title="Ganti link di iklan">
          Pakai menu Cek tracking &amp; link iklan di halaman untuk membuat link baru dengan domain ini. Link lama di{" "}
          <span className="font-mono">.scail.id</span> tetap jalan.
        </Step>
      </ol>
    </div>
  );
}
