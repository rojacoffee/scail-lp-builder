"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { clearBlockedSendersAction, saveLeadGuardAction } from "@/app/actions/leads";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type Guard = { enabled: boolean; minNameLen: number; perPhonePerHour: number; perIpPerHour: number; minFillSeconds: number; blockedPhones: string[] };

export function LeadGuardForm({ brandId, initial, blockedSenders }: { brandId: string; initial: Guard; blockedSenders: number }) {
  const [g, setG] = useState({ ...initial, blockedPhones: initial.blockedPhones.join("\n") });
  const [pending, start] = useTransition();
  const num = (k: "minNameLen" | "perPhonePerHour" | "perIpPerHour" | "minFillSeconds", label: string, hint: string, max: number) => (
    <div className="space-y-1.5">
      <Label htmlFor={`guard-${k}`}>{label}</Label>
      <Input id={`guard-${k}`} type="number" min={0} max={max} value={g[k]} onChange={(e) => setG({ ...g, [k]: Number(e.target.value) })} className="max-w-28" disabled={!g.enabled} />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await saveLeadGuardAction(brandId, g);
          if (res.error) toast.error(res.error);
          else toast.success(res.ok);
        });
      }}
    >
      <label className="flex items-center gap-3 text-sm font-medium text-ink">
        <Switch checked={g.enabled} onCheckedChange={(v) => setG({ ...g, enabled: v })} />
        Tahan lead yang mencurigakan
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {num("perPhonePerHour", "Maksimal kiriman per nomor per jam", "Kiriman berikutnya dari nomor yang sama ditahan. 0 = tanpa batas.", 50)}
        {num("perIpPerHour", "Maksimal kiriman per pengirim per jam", "Dihitung per jaringan. Operator seluler memakai satu jaringan untuk banyak orang, jadi jangan terlalu kecil. 0 = tanpa batas.", 200)}
        {num("minFillSeconds", "Minimal detik sebelum form dikirim", "Form yang terkirim lebih cepat dari ini setelah halaman dibuka biasanya bot. 0 = mati.", 60)}
        {num("minNameLen", "Minimal huruf nama", "Nama lebih pendek ditolak dengan pesan ke pengisi. 0 = mati.", 20)}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="guard-phones">Nomor yang diblokir</Label>
        <Textarea id="guard-phones" rows={3} value={g.blockedPhones} onChange={(e) => setG({ ...g, blockedPhones: e.target.value })} placeholder="Satu nomor per baris, mis. 081234567890" disabled={!g.enabled} />
        <p className="text-xs text-muted-foreground">Kiriman dari nomor ini selalu ditahan. Tombol &quot;Blokir pengirim&quot; di detail lead juga menambah nomor ke sini.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : "Simpan"}</Button>
        {blockedSenders > 0 ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await clearBlockedSendersAction(brandId);
                if (res.error) toast.error(res.error);
                else toast.success(res.ok);
              })
            }
          >
            Lepas {blockedSenders} pengirim yang diblokir
          </Button>
        ) : null}
      </div>
    </form>
  );
}
