"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { csCreateOrderAction, csFindClickAction, csListClicksAction, lockCsAction, unlockCsAction } from "@/app/actions/cs-orders";
import { WaOrderDesk } from "@/components/brand/wa-orders";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function CsUnlock({ token }: { token: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await unlockCsAction(token, pin, name);
          if (res.error) return void toast.error(res.error);
          router.refresh();
        });
      }}
    >
      <p className="text-sm text-muted-foreground">Masukkan nama dan PIN dari admin. Akses tersimpan di HP ini selama 12 jam.</p>
      <div className="space-y-1">
        <Label htmlFor="cs-name">Nama kamu</Label>
        <Input id="cs-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="cs-pin">PIN (6 angka)</Label>
        <Input id="cs-pin" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="max-w-40 font-mono tracking-widest" />
      </div>
      <Button type="submit" disabled={pending || pin.length !== 6 || !name.trim()}>{pending ? "Memeriksa…" : "Masuk"}</Button>
    </form>
  );
}

export function CsDesk({ token, name }: { token: string; name: string }) {
  const router = useRouter();
  const [, start] = useTransition();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">Masuk sebagai <b className="text-ink">{name}</b></span>
        <Button size="sm" variant="ghost" onClick={() => start(async () => { await lockCsAction(token); router.refresh(); })}>Keluar</Button>
      </div>
      <WaOrderDesk
        find={(codes) => csFindClickAction(token, codes)}
        list={(at) => csListClicksAction(token, at)}
        create={(input) => csCreateOrderAction(token, input)}
        onSaved={() => router.refresh()}
      />
    </div>
  );
}

const META_LABEL: Record<string, string> = { SENT: "Terkirim ke Meta", FAILED: "Gagal kirim ke Meta", SKIPPED: "Tidak dikirim ke Meta", PENDING: "Menunggu" };

export function CsOrdersToday({ orders }: { orders: { id: string; at: string; buyer: string; phone: string; value: number; by: string | null; meta: string; cancelled: boolean }[] }) {
  if (orders.length === 0) return <p className="text-sm text-muted-foreground">Belum ada.</p>;
  return (
    <ul className="divide-y text-sm">
      {orders.map((o) => (
        <li key={o.id} className={`flex items-start justify-between gap-3 py-2 ${o.cancelled ? "opacity-60" : ""}`}>
          <div>
            <div className="text-ink">{o.buyer}</div>
            <div className="text-xs text-muted-foreground">{[o.at, o.buyer === o.phone ? null : o.phone, o.by].filter(Boolean).join(" · ")}</div>
          </div>
          <div className="text-right">
            <div className="tabular-nums text-ink">Rp{o.value.toLocaleString("id-ID")}</div>
            <div className="text-xs text-muted-foreground">{o.cancelled ? "Dibatalkan" : META_LABEL[o.meta] ?? o.meta}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}
