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

export function PixelForm({ brandId, initial }: { brandId: string; initial: { metaPixelIds: string[]; tiktokPixelIds: string[]; ga4: string; clarity: string } }) {
  const [meta, setMeta] = useState(initial.metaPixelIds.length ? initial.metaPixelIds : [""]);
  const [tiktok, setTiktok] = useState(initial.tiktokPixelIds);
  const [ga4, setGa4] = useState(initial.ga4);
  const [clarity, setClarity] = useState(initial.clarity);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const res = await saveTrackingAction({ brandId, metaPixelIds: meta, tiktokPixelIds: tiktok, ga4, clarity });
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
      {error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : "Simpan pixel"}</Button>
    </form>
  );
}
