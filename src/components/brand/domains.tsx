"use client";

import { useActionState, useState, useTransition } from "react";
import { CheckCircle2, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  addDomainAction,
  checkDomainAction,
  confirmDomainAction,
  removeDomainAction,
  setDomainHomeAction,
  setPrimaryDomainAction,
  type DomainState,
} from "@/app/actions/domains";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DomainGuide } from "./domain-guide";

type PageOpt = { id: string; title: string; slug: string };
type Rec = { id: string; type: string; name: string; content: string; proxied: boolean; priority?: number };
type D = {
  id: string;
  kind: string;
  dnsInstructions: { type: string; name: string; value: string; note: string }[];
  hostname: string;
  zoneName: string;
  status: string;
  nameServers: string[];
  currentNs: string[];
  homePageId: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  /** The brand's canonical domain for search engines (only meaningful when active). */
  primary: boolean;
};

const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  AWAITING_REVIEW: { label: "Cek record DNS", variant: "outline" },
  PENDING_NS: { label: "Menunggu nameserver", variant: "secondary" },
  PENDING_DNS: { label: "Menunggu CNAME", variant: "secondary" },
  ACTIVE: { label: "Aktif", variant: "default" },
  FAILED: { label: "Gagal", variant: "destructive" },
};

function report(res: DomainState) {
  if (res?.error) toast.error(res.error);
  else if (res?.ok) toast.success(res.ok);
}

export function AddDomainForm({ brandId, pages, saasEnabled }: { brandId: string; pages: PageOpt[]; saasEnabled: boolean }) {
  const [state, action, pending] = useActionState<DomainState, FormData>(addDomainAction, undefined);
  const [mode, setMode] = useState<"ns" | "cname">("ns");
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="brandId" value={brandId} />
      <input type="hidden" name="mode" value={mode} />
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Cara menghubungkan">
        {(
          [
            ["ns", "Ganti nameserver", "Untuk domain utama atau subdomain. DNS domain pindah ke Cloudflare Scail (record lama disalin)."],
            ["cname", saasEnabled ? "Tambah CNAME" : "Tambah CNAME (segera)", "Khusus subdomain, termasuk www. DNS tetap di provider lama, cukup tambah dua record."],
          ] as const
        ).map(([value, title, desc]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={`rounded-lg border p-3 text-left text-sm ${mode === value ? "border-brand ring-2 ring-brand/30" : "hover:bg-muted/40"}`}
          >
            <div className="font-medium text-ink">{title}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{desc}</div>
          </button>
        ))}
      </div>
      <DomainGuide mode={mode} />
      {mode === "cname" && !saasEnabled ? (
        <p className="rounded-md bg-warning/15 px-3 py-2 text-sm text-ink">Mode CNAME belum aktif. Untuk sekarang pakai mode nameserver.</p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="hostname">Domain</Label>
          <Input
            id="hostname"
            name="hostname"
            placeholder={mode === "ns" ? "nierastudio.id atau promo.nierastudio.id" : "promo.nierastudio.id atau www.nierastudio.id"}
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="homePageId">Halaman utama domain ini</Label>
          <select id="homePageId" name="homePageId" className="h-9 w-full rounded-md border bg-card px-3 text-sm">
            <option value="">Sama dengan halaman utama brand</option>
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} (/{p.slug})
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Halaman lain tetap bisa dibuka dengan link yang sama, mis. domain-kamu.id/order-niera.
        {mode === "ns"
          ? " Nameserver yang diganti selalu milik domain utamanya (mis. nierastudio.id), walaupun yang dipakai subdomain. Jangan dicampur dengan nameserver lama."
          : " Domain utama dan email tidak tersentuh."}
      </p>
      {state?.error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p> : null}
      {state?.ok ? <p className="rounded-md bg-success/10 px-3 py-2 text-sm text-ink">{state.ok}</p> : null}
      <Button type="submit" disabled={pending || (mode === "cname" && !saasEnabled)}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {pending ? "Menyiapkan di Cloudflare…" : "Tambah domain"}
      </Button>
    </form>
  );
}

function CopyLine({ value }: { value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 font-mono text-sm">
      <span className="select-all">{value}</span>
      <button
        type="button"
        className="text-muted-foreground hover:text-foreground"
        aria-label={`Salin ${value}`}
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          toast.success("Tersalin");
        }}
      >
        <Copy className="size-4" />
      </button>
    </div>
  );
}

export function DomainCard({ domain, records, pages }: { domain: D; records: Rec[]; pages: PageOpt[] }) {
  const [pending, start] = useTransition();
  const [confirmed, setConfirmed] = useState(false);
  const status = STATUS[domain.status] ?? STATUS.PENDING_NS;
  const mail = records.filter((r) => ["MX", "TXT"].includes(r.type));
  const sameName = records.filter((r) => r.name === domain.hostname && ["A", "AAAA", "CNAME"].includes(r.type));
  const nsSwitched = domain.nameServers.length > 0 && domain.nameServers.every((ns) => domain.currentNs.includes(ns.toLowerCase()));

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-ink">{domain.hostname}</span>
            <Badge variant={status.variant}>{status.label}</Badge>
            {domain.status === "ACTIVE" && domain.primary ? <Badge variant="outline">Alamat utama</Badge> : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {domain.kind === "SAAS" ? "Mode CNAME" : "Mode nameserver"}
            {domain.hostname !== domain.zoneName ? ` · domain utama: ${domain.zoneName}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {domain.status === "ACTIVE" && !domain.primary ? (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              title="Domain lain tetap bisa dibuka, tapi mesin pencari diarahkan ke alamat utama"
              onClick={() => start(() => setPrimaryDomainAction(domain.id))}
            >
              Jadikan alamat utama
            </Button>
          ) : null}
          {domain.status === "ACTIVE" ? (
            <Button asChild size="sm" variant="outline">
              <a href={`https://${domain.hostname}/`} target="_blank" rel="noopener">
                Buka <ExternalLink className="size-3.5" />
              </a>
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              confirm(
                domain.status === "ACTIVE"
                  ? `Lepas ${domain.hostname}? Halaman tidak bisa dibuka lagi di domain ini. Nameserver domain tetap di Cloudflare Scail sampai kamu menggantinya di registrar.`
                  : `Batalkan ${domain.hostname}?`,
              ) && start(async () => report(await removeDomainAction(domain.id)))
            }
          >
            Lepas
          </Button>
        </div>
      </div>

      {domain.status === "AWAITING_REVIEW" ? (
        <div className="space-y-3">
          <p className="text-sm text-ink">
            Cloudflare sudah menyalin record DNS yang ada di {domain.zoneName}. Setelah nameserver diganti, record inilah yang dipakai, jadi pastikan email dan
            layanan lain tetap tercantum.
          </p>
          <div className="max-h-72 overflow-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Tipe</th>
                  <th className="px-3 py-2 font-medium">Nama</th>
                  <th className="px-3 py-2 font-medium">Isi</th>
                </tr>
              </thead>
              <tbody className="divide-y font-mono">
                {records.map((r) => (
                  <tr key={r.id} className={sameName.includes(r) ? "bg-warning/15" : ""}>
                    <td className="px-3 py-1.5">{r.type}</td>
                    <td className="px-3 py-1.5 break-all">{r.name}</td>
                    <td className="px-3 py-1.5 break-all">
                      {r.priority != null ? `${r.priority} ` : ""}
                      {r.content}
                    </td>
                  </tr>
                ))}
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-4 text-center font-sans text-muted-foreground">
                      Tidak ada record yang terdeteksi.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{mail.length ? `Ada ${mail.length} record email/verifikasi (MX/TXT). Itu tetap ikut.` : "Tidak ada record email (MX). Kalau domain ini dipakai untuk email, cek dulu ke penyedia email sebelum lanjut."}</li>
            {sameName.length ? <li>Record yang ditandai kuning untuk {domain.hostname} akan diganti supaya mengarah ke landing page.</li> : null}
          </ul>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            Saya sudah mengecek record di atas dan siap mengganti nameserver {domain.zoneName}.
          </label>
          <Button disabled={!confirmed || pending} onClick={() => start(async () => report(await confirmDomainAction(domain.id)))}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : null} Lanjut, tampilkan nameserver
          </Button>
        </div>
      ) : null}

      {domain.status === "PENDING_DNS" ? (
        <div className="space-y-3">
          <p className="text-sm text-ink">
            Buka pengaturan DNS {domain.zoneName} di provider domain kamu, lalu tambahkan record berikut. Nameserver tidak perlu diubah.
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead className="bg-muted text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Tipe</th>
                  <th className="px-3 py-2 font-medium">Nama / Host</th>
                  <th className="px-3 py-2 font-medium">Nilai / Target</th>
                  <th className="px-3 py-2 font-medium"></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {domain.dnsInstructions.map((r, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 font-mono">{r.type}</td>
                    <td className="px-3 py-2">
                      <CopyLine value={r.type === "CNAME" ? r.name.replace(`.${domain.zoneName}`, "") : r.name} />
                    </td>
                    <td className="px-3 py-2">
                      <CopyLine value={r.value} />
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Di sebagian provider, kolom Nama cukup diisi bagian depannya saja (mis. <span className="font-mono">promo</span>). Kalau DNS kamu di Cloudflare,
            matikan proxy (awan abu-abu) untuk record ini.
            {domain.lastCheckedAt ? ` · dicek ${new Date(domain.lastCheckedAt).toLocaleString("id-ID")}` : ""}
          </p>
          <Button variant="outline" disabled={pending} onClick={() => start(async () => report(await checkDomainAction(domain.id)))}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : null} Cek status sekarang
          </Button>
        </div>
      ) : null}

      {domain.status === "PENDING_NS" ? (
        <div className="space-y-3">
          <p className="text-sm text-ink">
            Buka panel registrar tempat kamu membeli <span className="font-medium">{domain.zoneName}</span> (mis. Niagahoster, Rumahweb, IDCloudHost), cari menu
            Nameserver, lalu ganti semua nameserver menjadi dua ini:
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {domain.nameServers.map((ns) => (
              <CopyLine key={ns} value={ns} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Nameserver saat ini: {domain.currentNs.length ? domain.currentNs.join(", ") : "belum terbaca"}
            {nsSwitched ? " (sudah benar, tinggal menunggu Cloudflare memverifikasi)" : ""}
            {domain.lastCheckedAt ? ` · dicek ${new Date(domain.lastCheckedAt).toLocaleString("id-ID")}` : ""}
          </p>
          <Button variant="outline" disabled={pending} onClick={() => start(async () => report(await checkDomainAction(domain.id)))}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : null} Cek status sekarang
          </Button>
        </div>
      ) : null}

      {domain.status === "ACTIVE" ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <CheckCircle2 className="size-4 text-success" />
          <span>Halaman utama:</span>
          <select
            defaultValue={domain.homePageId ?? ""}
            disabled={pending}
            onChange={(e) =>
              start(async () => {
                await setDomainHomeAction(domain.id, e.target.value);
                toast.success("Halaman utama domain diperbarui");
              })
            }
            className="h-8 rounded-md border bg-card px-2 text-sm"
          >
            <option value="">Sama dengan halaman utama brand</option>
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} (/{p.slug})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {domain.lastError ? <p className="text-sm text-destructive">{domain.lastError}</p> : null}
    </section>
  );
}
