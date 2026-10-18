"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { bulkSetLeadStatusAction, saveLeadNotifyAction } from "@/app/actions/leads";
import { LEAD_STATUSES, LEAD_STATUS_LABEL, type LeadStatusValue } from "@/lib/lead-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Row = { id: string; name: string; phone: string | null; status: string; page: string | null; source: string | null; at: string };

export function LeadList({ brandId, base, leads }: { brandId: string; base: string; leads: Row[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<LeadStatusValue>("CONTACTED");
  const [pending, start] = useTransition();
  const allChecked = selected.size === leads.length && leads.length > 0;
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b bg-muted/40 px-4 py-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(leads.map((l) => l.id)))} aria-label="Pilih semua di halaman ini" />
          {selected.size ? `${selected.size} dipilih` : "Pilih"}
        </label>
        {selected.size ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Ubah status ke</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as LeadStatusValue)} className="h-8 rounded-md border bg-card px-2 text-sm" aria-label="Status baru">
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {LEAD_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await bulkSetLeadStatusAction(brandId, [...selected], status);
                  if (res.error) toast.error(res.error);
                  else {
                    toast.success(`${res.count} lead diperbarui`);
                    setSelected(new Set());
                  }
                })
              }
            >
              Terapkan
            </Button>
          </div>
        ) : null}
      </div>
      <ul className="divide-y">
        {leads.map((l) => (
          <li key={l.id} className="flex items-start gap-3 px-4 py-3 hover:bg-muted/40">
            <input type="checkbox" className="mt-1.5" checked={selected.has(l.id)} onChange={() => toggle(l.id)} aria-label={`Pilih ${l.name}`} />
            <Link href={`${base}/${l.id}`} className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink">{l.name}</span>
                  <Badge variant={l.status === "NEW" ? "default" : "secondary"}>{LEAD_STATUS_LABEL[l.status as LeadStatusValue]}</Badge>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  {l.phone ? <span>{l.phone}</span> : null}
                  {l.page ? <span>{l.page}</span> : null}
                  {l.source ? <span>{l.source}</span> : null}
                </div>
              </div>
              <time className="text-xs text-muted-foreground">{l.at}</time>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LeadNotifyForm({ brandId, recipients }: { brandId: string; recipients: { email: string; confirmed: boolean }[] }) {
  const [value, setValue] = useState(recipients.map((r) => r.email).join(", "));
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await saveLeadNotifyAction(brandId, value);
            if (res.error) toast.error(res.error);
            else if (res.ok) toast.success(res.ok);
          });
        }}
      >
        <label htmlFor="notify" className="shrink-0 text-sm text-muted-foreground">Email notifikasi lead baru</label>
        <input
          id="notify"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="owner@brand.com, admin@brand.com"
          className="h-9 min-w-0 flex-1 rounded-md border bg-card px-3 text-sm"
        />
        <Button type="submit" size="sm" variant="outline" className="h-9" disabled={pending}>
          Simpan
        </Button>
      </form>
      {recipients.length ? (
        <div className="flex flex-wrap gap-2 text-xs">
          {recipients.map((r) => (
            <span key={r.email} className={`rounded-full border px-2 py-0.5 ${r.confirmed ? "border-success/40 text-ink" : "text-muted-foreground"}`}>
              {r.email} · {r.confirmed ? "aktif" : "menunggu konfirmasi di email"}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
