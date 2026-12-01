"use client";

import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { saveTrackingAction } from "@/app/actions/tracking";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function IdList({ label, hint, values, onChange, placeholder }: { label: string; hint: string; values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {values.map((v, i) => (
        <div key={i} className="flex gap-2">
          <Input value={v} placeholder={placeholder} onChange={(e) => onChange(values.map((x, j) => (j === i ? e.target.value : x)))} className="font-mono" />
          <Button type="button" variant="ghost" size="icon" aria-label="Hapus" onClick={() => onChange(values.filter((_, j) => j !== i))}>
            <X className="size-4" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...values, ""])} disabled={values.length >= 10}>
        <Plus className="size-4" /> Tambah ID
      </Button>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export function PixelForm({
  brandId,
  initial,
}: {
  brandId: string;
  initial: { metaPixelIds: string[]; tiktokPixelIds: string[]; ga4: string; clarity: string; capiPixels: string[]; testEventCode: string };
}) {
  const [meta, setMeta] = useState(initial.metaPixelIds.length ? initial.metaPixelIds : [""]);
  const [tiktok, setTiktok] = useState(initial.tiktokPixelIds);
  const [ga4, setGa4] = useState(initial.ga4);
  const [clarity, setClarity] = useState(initial.clarity);
  const [capiTokens, setCapiTokens] = useState<Record<string, string>>({});
  const [testCode, setTestCode] = useState(initial.testEventCode);
  const savedMeta = initial.metaPixelIds;
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const res = await saveTrackingAction({ brandId, metaPixelIds: meta, tiktokPixelIds: tiktok, ga4, clarity, capiTokens, testEventCode: testCode });
          if (!res?.error) setCapiTokens({});
          if (res?.error) setError(res.error);
          else if (res?.ok) toast.success(res.ok);
        });
      }}
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <IdList label="Meta Pixel ID" hint="Angka dari Events Manager. Bisa lebih dari satu." values={meta} onChange={setMeta} placeholder="123456789012345" />
        <IdList label="TikTok Pixel ID" hint="Kode dari TikTok Events Manager, mis. CXXXXXXXXXXXXXXXXXX." values={tiktok} onChange={setTiktok} placeholder="C123ABC456DEF789GHI0" />
        <div className="space-y-2">
          <Label htmlFor="ga4">GA4 Measurement ID</Label>
          <Input id="ga4" value={ga4} onChange={(e) => setGa4(e.target.value)} placeholder="G-XXXXXXXXXX" className="font-mono" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="clarity">Microsoft Clarity Project ID</Label>
          <Input id="clarity" value={clarity} onChange={(e) => setClarity(e.target.value)} placeholder="abcd1234ef" className="font-mono" />
          <p className="text-xs text-muted-foreground">Heatmap dan rekaman sesi gratis dari Microsoft.</p>
        </div>
      </div>
      {savedMeta.length ? (
        <div className="space-y-3 rounded-lg border p-4">
          <div>
            <div className="font-medium text-ink">Meta Conversions API (opsional)</div>
            <p className="text-xs text-muted-foreground">
              Event klik tombol dan form juga dikirim dari server, jadi tetap tercatat walau browser memblokir Pixel. Token dibuat di Events Manager → pilih
              Pixel → Settings → Conversions API → Generate access token. Token disimpan terenkripsi dan tidak ditampilkan lagi.
            </p>
          </div>
          {meta.map((x) => x.trim()).filter(Boolean).join(",") !== savedMeta.join(",") ? (
            <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-ink">
              Daftar Meta Pixel berubah. Klik Simpan pixel dulu, setelah itu kolom token untuk pixel baru muncul di sini.
            </p>
          ) : null}
          {savedMeta.map((id) => {
            const stored = initial.capiPixels.includes(id);
            const v = capiTokens[id] ?? "";
            return (
              <div key={id} className="space-y-1.5">
                <Label htmlFor={`capi-${id}`} className="font-mono text-xs">
                  Pixel {id} {stored ? <span className="ml-1 font-sans text-success">· token tersimpan</span> : null}
                </Label>
                <div className="flex gap-2">
                  <Input
                    id={`capi-${id}`}
                    type="password"
                    autoComplete="off"
                    value={v === "-" ? "" : v}
                    placeholder={stored ? "Kosongkan untuk tetap memakai token lama" : "Tempel access token"}
                    onChange={(e) => setCapiTokens({ ...capiTokens, [id]: e.target.value })}
                    className="font-mono"
                  />
                  {stored ? (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setCapiTokens({ ...capiTokens, [id]: "-" })} disabled={v === "-"}>
                      {v === "-" ? "Akan dihapus" : "Hapus token"}
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
          <div className="space-y-1.5">
            <Label htmlFor="test-code">Test event code (opsional, untuk uji di Events Manager)</Label>
            <Input id="test-code" value={testCode} onChange={(e) => setTestCode(e.target.value)} placeholder="TEST12345" className="max-w-56 font-mono" />
            <p className="text-xs text-muted-foreground">Kosongkan lagi setelah selesai uji, supaya event masuk ke data asli.</p>
          </div>
        </div>
      ) : null}
      {error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : "Simpan pixel"}</Button>
    </form>
  );
}
