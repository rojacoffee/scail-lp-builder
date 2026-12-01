"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ClipboardPaste, MousePointerClick, RotateCw, X } from "lucide-react";
import { cancelWaOrderAction, createCsLinkAction, resendWaOrderAction, resetCsPinAction, revokeCsLinkAction, saveOrderWaSettingsAction, type ClickCard } from "@/app/actions/wa-orders";
import type { OrderInputValue } from "@/lib/wa-orders-types";
import { decodeWaCodes } from "@/lib/wa-code";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

/** Current WIB time as a datetime-local value. */
const wibNow = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16);
const rupiah = (digits: string) => (digits ? Number(digits).toLocaleString("id-ID") : "");

function ClickInfo({ c }: { c: ClickCard }) {
  return (
    <div className="space-y-0.5 text-sm">
      <p className="font-medium text-ink">{c.campaign ?? "Tanpa UTM campaign"}</p>
      <p className="text-muted-foreground">
        {[c.content && `Iklan: ${c.content}`, c.source && `Sumber: ${c.source}`].filter(Boolean).join(" · ") || "Tanpa UTM iklan"}
      </p>
      <p className="text-muted-foreground">
        {c.page} · {c.at}
        {c.device ? ` · ${c.device}` : ""}
      </p>
      {c.orders > 0 ? <p className="text-warning">Klik ini sudah punya {c.orders} order.</p> : null}
    </div>
  );
}

/** Server actions the desk calls; bound to a brand (dashboard) or a CS link token. */
export type DeskApi = {
  find: (codes: string[]) => Promise<{ error?: string; click?: ClickCard | null }>;
  list: (chatAtLocal: string) => Promise<{ error?: string; clicks?: ClickCard[] }>;
  create: (input: OrderInputValue) => Promise<{ error?: string; ok?: string; capi?: string }>;
};

export function WaOrderDesk({ find, list, create, onSaved }: DeskApi & { onSaved?: () => void }) {
  const [pasted, setPasted] = useState("");
  const [click, setClick] = useState<ClickCard | null>(null);
  const [match, setMatch] = useState<"CODE" | "TIME" | "NONE" | null>(null);
  const [lookedUp, setLookedUp] = useState(false);
  const [chatAt, setChatAt] = useState(wibNow);
  const [nearby, setNearby] = useState<ClickCard[] | null>(null);
  const [form, setForm] = useState({ phone: "", name: "", city: "", value: "", items: "", paidAt: wibNow() });
  const [pending, start] = useTransition();

  const reset = () => {
    setPasted("");
    setClick(null);
    setMatch(null);
    setLookedUp(false);
    setNearby(null);
    setChatAt(wibNow());
    setForm({ phone: "", name: "", city: "", value: "", items: "", paidAt: wibNow() });
  };

  const readPaste = (text: string) => {
    setPasted(text);
    setNearby(null);
    const codes = decodeWaCodes(text);
    if (!text.trim()) {
      setLookedUp(false);
      setClick(null);
      setMatch(null);
      return;
    }
    start(async () => {
      const res = await find(codes);
      if (res.error) return void toast.error(res.error);
      setLookedUp(true);
      setClick(res.click ?? null);
      setMatch(res.click ? "CODE" : null);
    });
  };

  const canSave = !!match && form.phone.trim() && Number(form.value) > 0;
  // The "no code" box stays open while a nearby click is picked.
  const noCode = lookedUp && match !== "CODE";
  const selectedId = click?.id ?? null;

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="wa-paste">1. Tempel pesan pembeli yang dari LP</Label>
        <Textarea
          id="wa-paste"
          rows={3}
          value={pasted}
          onChange={(e) => readPaste(e.target.value)}
          placeholder="Di WhatsApp: tekan lama pesan pembeli yang berbunyi seperti teks tombol LP → Salin, lalu tempel di sini."
        />
        <p className="text-xs text-muted-foreground">Salin dari chat, jangan diketik ulang: kodenya tidak terlihat dan ikut tersalin.</p>
      </div>

      {click && match === "CODE" ? (
        <div className="rounded-lg border border-success/40 bg-success/10 p-3">
          <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-success">
            <ClipboardPaste className="size-4" aria-hidden /> Cocok dengan klik dari LP
          </p>
          <ClickInfo c={click} />
        </div>
      ) : null}

      {noCode ? (
        <div className="space-y-3 rounded-lg border p-3">
          <p className="text-sm text-ink">
            Kode tidak ditemukan di pesan ini (mungkin diketik ulang). Pilih klik yang jamnya paling dekat dengan chat masuk, atau simpan tanpa klik.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="wa-chat-at">Jam chat masuk (WIB)</Label>
              <Input id="wa-chat-at" type="datetime-local" value={chatAt} onChange={(e) => setChatAt(e.target.value)} className="w-auto" />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await list(chatAt);
                  if (res.error) return void toast.error(res.error);
                  setNearby(res.clicks ?? []);
                })
              }
            >
              <MousePointerClick className="size-4" /> Lihat klik sekitar jam ini
            </Button>
            <Button type="button" variant={match === "NONE" ? "default" : "ghost"} onClick={() => { setMatch("NONE"); setClick(null); }}>
              Tanpa klik
            </Button>
          </div>
          {nearby ? (
            nearby.length === 0 ? (
              <p className="text-sm text-muted-foreground">Tidak ada klik WA 30 menit sebelum jam itu.</p>
            ) : (
              <ul className="space-y-2" role="radiogroup" aria-label="Klik WA sekitar jam chat">
                {nearby.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedId === c.id}
                      onClick={() => { setClick(c); setMatch("TIME"); }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${selectedId === c.id ? "border-primary bg-primary/5" : "hover:bg-muted"}`}
                    >
                      <ClickInfo c={c} />
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
          {match === "NONE" ? <p className="text-sm text-muted-foreground">Disimpan tanpa klik. Purchase tetap dikirim ke Meta dengan nomor HP pembeli.</p> : null}
        </div>
      ) : null}

      {match ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await create({
                clickId: match === "NONE" ? null : click?.id ?? null,
                match,
                phone: form.phone,
                name: form.name,
                city: form.city,
                value: Number(form.value),
                items: form.items,
                paidAt: form.paidAt,
              });
              if (res.error) return void toast.error(res.error);
              toast.success(`${res.ok} ${res.capi ?? ""}`);
              reset();
              onSaved?.();
            });
          }}
        >
          <p className="text-sm font-semibold text-ink">2. Data order</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="wo-phone">Nomor WA pembeli *</Label>
              <Input id="wo-phone" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="08xxxxxxxxxx" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wo-value">Nilai order (Rp) *</Label>
              <Input id="wo-value" inputMode="numeric" value={rupiah(form.value)} onChange={(e) => setForm({ ...form, value: e.target.value.replace(/\D/g, "").slice(0, 11) })} placeholder="150.000" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wo-name">Nama pembeli</Label>
              <Input id="wo-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nama pembeli" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wo-city">Kota</Label>
              <Input id="wo-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Kota pembeli" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wo-items">Produk</Label>
              <Input id="wo-items" value={form.items} onChange={(e) => setForm({ ...form, items: e.target.value })} placeholder="mis. 2 box" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wo-paid">Tanggal bayar (WIB)</Label>
              <Input id="wo-paid" type="datetime-local" value={form.paidAt} onChange={(e) => setForm({ ...form, paidAt: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Nama, kota, dan nomor HP dikirim ke Meta dalam bentuk acak (hash) supaya order bisa dicocokkan ke iklan.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !canSave}>{pending ? "Menyimpan…" : "Tandai terbayar"}</Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={reset}>Batal</Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export function WaOrderActions({ orderId, capiStatus, cancelled }: { orderId: string; capiStatus: string; cancelled: boolean }) {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.error) toast.error(res.error);
      else if (res.ok) toast.success(res.ok);
    });
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {!cancelled && (capiStatus === "FAILED" || capiStatus === "SKIPPED" || capiStatus === "PENDING") ? (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => resendWaOrderAction(orderId))}>
          <RotateCw className="size-4" /> Kirim ulang
        </Button>
      ) : null}
      {!cancelled ? (
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          disabled={pending}
          onClick={() => {
            if (confirm("Batalkan order ini? Purchase yang sudah terkirim ke Meta tidak bisa ditarik.")) run(() => cancelWaOrderAction(orderId));
          }}
        >
          <X className="size-4" /> Batalkan
        </Button>
      ) : null}
    </div>
  );
}

export function CapiBadge({ status, error }: { status: string; error: string | null }) {
  const map: Record<string, { label: string; variant: "secondary" | "outline" | "default" }> = {
    SENT: { label: "Terkirim ke Meta", variant: "secondary" },
    FAILED: { label: "Gagal kirim", variant: "outline" },
    SKIPPED: { label: "Tidak dikirim", variant: "outline" },
    PENDING: { label: "Menunggu", variant: "outline" },
  };
  const m = map[status] ?? map.PENDING;
  return (
    <span title={error ?? undefined}>
      <Badge variant={m.variant}>{m.label}</Badge>
      {error && status !== "SENT" ? <span className="mt-1 line-clamp-2 block w-56 text-xs text-muted-foreground">{error}</span> : null}
    </span>
  );
}

export function OrderWaSettings({ brandId, initial }: { brandId: string; initial: { enabled: boolean; addToBuyers: boolean } }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const save = (next: typeof s) => {
    setS(next);
    start(async () => {
      const res = await saveOrderWaSettingsAction(brandId, next);
      if (res.error) {
        toast.error(res.error);
        setS(s);
      } else toast.success(res.ok);
    });
  };
  return (
    <div className="space-y-3 text-sm">
      <label className="flex items-start gap-3">
        <Switch checked={s.enabled} disabled={pending} onCheckedChange={(v) => save({ ...s, enabled: v })} />
        <span>
          <span className="font-medium text-ink">Catat klik WA dan sisipkan kode tak terlihat</span>
          <span className="block text-muted-foreground">Berlaku untuk semua tombol WhatsApp di halaman yang sudah live.</span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <Switch checked={s.addToBuyers} disabled={pending} onCheckedChange={(v) => save({ ...s, addToBuyers: v })} />
        <span>
          <span className="font-medium text-ink">Masukkan order terbayar ke Data pembeli</span>
          <span className="block text-muted-foreground">Untuk notifikasi &quot;baru beli&quot;. Hanya order yang diisi nama pembelinya.</span>
        </span>
      </label>
    </div>
  );
}

export function CsLinks({ brandId, links }: { brandId: string; links: { id: string; label: string; url: string | null; lastUsed: string | null; orders: number }[] }) {
  const [label, setLabel] = useState("");
  const [shown, setShown] = useState<Record<string, { url?: string; pin: string }>>({});
  const [pending, start] = useTransition();
  const copy = (t: string) => void navigator.clipboard?.writeText(t).then(() => toast.success("Disalin"));
  return (
    <div className="space-y-4 text-sm">
      {links.map((l) => (
        <div key={l.id} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium text-ink">{l.label}</p>
              <p className="text-xs text-muted-foreground">{l.orders} order · {l.lastUsed ? `terakhir dipakai ${l.lastUsed}` : "belum dipakai"}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              {l.url ? <Button size="sm" variant="outline" onClick={() => copy(l.url!)}>Salin link</Button> : null}
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await resetCsPinAction(l.id);
                    if (res.error) return void toast.error(res.error);
                    setShown((s) => ({ ...s, [l.id]: { pin: res.pin! } }));
                  })
                }
              >
                PIN baru
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                disabled={pending}
                onClick={() => {
                  if (!confirm(`Cabut link "${l.label}"? CS yang memakainya tidak bisa masuk lagi.`)) return;
                  start(async () => {
                    const res = await revokeCsLinkAction(l.id);
                    if (res.error) toast.error(res.error);
                    else toast.success(res.ok);
                  });
                }}
              >
                Cabut
              </Button>
            </div>
          </div>
          {shown[l.id] ? <PinNote pin={shown[l.id].pin} /> : null}
        </div>
      ))}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await createCsLinkAction(brandId, label);
            if (res.error) return void toast.error(res.error);
            setShown((s) => ({ ...s, new: { url: res.url, pin: res.pin! } }));
            setLabel("");
          });
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="cs-label">Nama link</Label>
          <Input id="cs-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="mis. Tim CS" className="w-56" />
        </div>
        <Button type="submit" disabled={pending}>Buat link CS</Button>
      </form>
      {shown.new ? (
        <div className="space-y-2 rounded-lg border border-success/40 bg-success/10 p-3">
          <p className="font-medium text-ink">Link baru siap. Kirim link dan PIN ke tim CS lewat jalur terpisah kalau bisa.</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-card px-2 py-1 font-mono text-xs">{shown.new.url}</code>
            <Button size="sm" variant="outline" onClick={() => copy(shown.new!.url!)}>Salin</Button>
          </div>
          <PinNote pin={shown.new.pin} />
        </div>
      ) : null}
    </div>
  );
}

function PinNote({ pin }: { pin: string }) {
  return (
    <p className="text-ink">
      PIN: <b className="font-mono text-base tracking-widest">{pin}</b>{" "}
      <span className="text-xs text-muted-foreground">Hanya tampil sekarang. Kalau lupa, buat PIN baru.</span>
    </p>
  );
}
