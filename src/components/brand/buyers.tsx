"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2, Upload } from "lucide-react";
import { addBuyerAction, commitBuyerImportAction, deleteBuyersAction, previewBuyerImportAction } from "@/app/actions/buyers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const SOURCE_OPTIONS = [
  ["SHOPEE", "Shopee"],
  ["TIKTOK", "TikTok Shop"],
  ["TOKOPEDIA", "Tokopedia"],
  ["WHATSAPP", "WhatsApp"],
  ["OFFLINE", "Toko offline"],
  ["OTHER", "Lainnya"],
] as const;

type Mapping = { name: number; city: number; product: number; date: number };
const FIELDS: [keyof Mapping, string, boolean][] = [
  ["name", "Nama pembeli", true],
  ["city", "Kota", false],
  ["product", "Produk", false],
  ["date", "Tanggal order", false],
];
const selectCls = "h-9 w-full rounded-md border bg-card px-2 text-sm";

export function BuyerImport({ brandId }: { brandId: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[] | null>(null);
  const [map, setMap] = useState<Mapping>({ name: -1, city: -1, product: -1, date: -1 });
  const [source, setSource] = useState("OTHER");
  const [fixedDate, setFixedDate] = useState("");
  const [total, setTotal] = useState(0);
  const [check, setCheck] = useState<{ rows: number; sample: { name: string; city: string; product: string; date: string }[]; note?: string } | null>(null);
  const [pending, start] = useTransition();

  const form = (dryRun: "0" | "1") => {
    const fd = new FormData();
    fd.set("file", file!);
    for (const [k] of FIELDS) fd.set(k, String(map[k]));
    fd.set("source", source);
    fd.set("fixedDate", fixedDate);
    fd.set("dryRun", dryRun);
    return fd;
  };
  const reset = () => {
    setFile(null);
    setHeaders(null);
    setCheck(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.csv"
          aria-label="File pesanan"
          className="max-w-full text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-3 file:py-1.5 file:text-sm"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            setHeaders(null);
            setCheck(null);
            if (!f) return;
            const fd = new FormData();
            fd.set("file", f);
            start(async () => {
              const res = await previewBuyerImportAction(brandId, fd);
              if (res.error) return void toast.error(res.error);
              setHeaders(res.headers ?? []);
              setMap(res.mapping ?? { name: -1, city: -1, product: -1, date: -1 });
              setSource(res.source ?? "OTHER");
              setTotal(res.rows ?? 0);
            });
          }}
        />
        {pending && !headers ? <span className="text-sm text-muted-foreground">Membaca file…</span> : null}
      </div>

      {headers ? (
        <div className="space-y-4 rounded-lg border p-4">
          <p className="text-sm text-ink">
            {total.toLocaleString("id-ID")} baris ditemukan. Cocokkan kolomnya. Nomor HP dan alamat tidak pernah diambil.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map(([k, label, required]) => (
              <div key={k} className="space-y-1">
                <Label htmlFor={`map-${k}`}>{label}{required ? " *" : ""}</Label>
                <select id={`map-${k}`} className={selectCls} value={map[k]} onChange={(e) => { setMap({ ...map, [k]: Number(e.target.value) }); setCheck(null); }}>
                  <option value={-1}>{required ? "Pilih kolom" : "Tidak ada"}</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>{h}</option>
                  ))}
                </select>
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="map-source">Sumber</Label>
              <select id="map-source" className={selectCls} value={source} onChange={(e) => setSource(e.target.value)}>
                {SOURCE_OPTIONS.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            {map.date < 0 ? (
              <div className="space-y-1">
                <Label htmlFor="map-fixed">Tanggal order semua baris *</Label>
                <Input id="map-fixed" type="date" value={fixedDate} onChange={(e) => { setFixedDate(e.target.value); setCheck(null); }} />
                <p className="text-xs text-muted-foreground">Isi tanggal asli order-nya. Notifikasi menampilkan waktu ini apa adanya.</p>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending || map.name < 0}
              onClick={() =>
                start(async () => {
                  const res = await commitBuyerImportAction(brandId, form("1"));
                  if (res.error) return void toast.error(res.error);
                  setCheck({ rows: res.rows ?? 0, sample: res.sample ?? [], note: res.ok });
                })
              }
            >
              Cek hasil
            </Button>
            <Button
              type="button"
              disabled={pending || !check || check.rows === 0}
              onClick={() =>
                start(async () => {
                  const res = await commitBuyerImportAction(brandId, form("0"));
                  if (res.error) return void toast.error(res.error);
                  toast.success(res.ok);
                  reset();
                })
              }
            >
              <Upload className="size-4" /> Import {check ? check.rows.toLocaleString("id-ID") : ""} pembeli
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={reset}>Batal</Button>
          </div>
          {check ? (
            <div className="space-y-2">
              <p className="text-sm text-ink">
                {check.rows.toLocaleString("id-ID")} pembeli siap diimport. Contoh tampilan di notifikasi:{check.note ? ` ${check.note}` : ""}
              </p>
              <ul className="divide-y rounded-md border text-sm">
                {check.sample.map((s, i) => (
                  <li key={i} className="flex flex-wrap gap-x-3 px-3 py-2">
                    <b className="text-ink">{s.name}</b>
                    <span className="text-muted-foreground">{s.city}</span>
                    <span className="text-ink">{s.product}</span>
                    <span className="text-muted-foreground">{s.date}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Current WIB time as a datetime-local value. */
const wibNow = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16);

export function BuyerAddForm({ brandId }: { brandId: string }) {
  const empty = { name: "", city: "", product: "", source: "WHATSAPP", orderedAt: "" };
  const [v, setV] = useState(() => ({ ...empty, orderedAt: wibNow() }));
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_160px_200px_auto] lg:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await addBuyerAction(brandId, v as never);
          if (res.error) return void toast.error(res.error);
          toast.success(res.ok);
          setV({ ...empty, source: v.source, orderedAt: wibNow() });
        });
      }}
    >
      <div className="space-y-1"><Label htmlFor="b-name">Nama *</Label><Input id="b-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Nama pembeli" /></div>
      <div className="space-y-1"><Label htmlFor="b-city">Kota</Label><Input id="b-city" value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} placeholder="Kota pembeli" /></div>
      <div className="space-y-1"><Label htmlFor="b-product">Produk</Label><Input id="b-product" value={v.product} onChange={(e) => setV({ ...v, product: e.target.value })} placeholder="Nama produk" /></div>
      <div className="space-y-1">
        <Label htmlFor="b-source">Sumber</Label>
        <select id="b-source" className={selectCls} value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })}>
          {SOURCE_OPTIONS.map(([val, l]) => (
            <option key={val} value={val}>{l}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1"><Label htmlFor="b-at">Waktu order (WIB)</Label><Input id="b-at" type="datetime-local" value={v.orderedAt} onChange={(e) => setV({ ...v, orderedAt: e.target.value })} /></div>
      <Button type="submit" disabled={pending || !v.name.trim()}>{pending ? "Menyimpan…" : "Tambah"}</Button>
    </form>
  );
}

export function DeleteBuyers({ brandId, target, label, confirmText }: { brandId: string; target: { ids?: string[]; batchId?: string; all?: boolean }; label: string; confirmText: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="text-destructive"
      disabled={pending}
      onClick={() => {
        if (!confirm(confirmText)) return;
        start(async () => {
          const res = await deleteBuyersAction(brandId, target);
          if (res.error) toast.error(res.error);
          else toast.success(res.ok);
        });
      }}
    >
      <Trash2 className="size-4" /> {label}
    </Button>
  );
}
