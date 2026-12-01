"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, Trash2 } from "lucide-react";
import {
  createWebhookAction,
  deleteWebhookAction,
  revealWebhookSecretAction,
  rotateWebhookSecretAction,
  testWebhookAction,
  updateWebhookAction,
} from "@/app/actions/webhooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type Hook = {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  deliveries: { id: string; event: string; ok: boolean; status: number | null; error: string | null; attempts: number; at: string }[];
};

const EVENT_LABEL: Record<string, string> = { "lead.created": "Lead baru", "lead.partial": "Lead belum selesai (langkah 1)", "order.paid": "Order WA terbayar", test: "Tes" };
const EVENTS = ["lead.created", "lead.partial", "order.paid"] as const;

function EventToggles({ value, disabled, onChange }: { value: string[]; disabled?: boolean; onChange: (next: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {EVENTS.map((e) => (
        <label key={e} className="flex items-center gap-2 text-sm">
          <Switch
            checked={value.includes(e)}
            disabled={disabled}
            onCheckedChange={(on) => {
              const next = on ? [...value, e] : value.filter((x) => x !== e);
              if (next.length) onChange(next);
              else toast.error("Pilih minimal satu event.");
            }}
          />
          {EVENT_LABEL[e]}
        </label>
      ))}
    </div>
  );
}

function copy(text: string) {
  void navigator.clipboard?.writeText(text).then(() => toast.success("Disalin"));
}

function Secret({ value }: { value: string }) {
  return (
    <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
      <p className="font-medium text-ink">Secret untuk cek tanda tangan</p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded bg-card px-2 py-1 font-mono text-xs">{value}</code>
        <Button type="button" size="sm" variant="outline" onClick={() => copy(value)}>
          <Copy className="size-4" /> Salin
        </Button>
      </div>
    </div>
  );
}

export function WebhookManager({ brandId, hooks, max }: { brandId: string; hooks: Hook[]; max: number }) {
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["lead.created"]);
  const [shown, setShown] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: string; secret?: string }>, id?: string) =>
    start(async () => {
      const res = await fn();
      if (res.error) toast.error(res.error);
      else if (res.ok) toast.success(res.ok);
      if (res.secret && id) setShown((s) => ({ ...s, [id]: res.secret! }));
    });

  return (
    <div className="space-y-5">
      {hooks.map((h) => (
        <div key={h.id} className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-all font-mono text-sm text-ink">{h.url}</p>
              <p className="mt-1 text-xs text-muted-foreground">{h.events.map((e) => EVENT_LABEL[e] ?? e).join(", ")}</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={h.active} disabled={pending} onCheckedChange={(v) => run(() => updateWebhookAction(h.id, { active: v }))} />
              {h.active ? "Aktif" : "Mati"}
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => testWebhookAction(h.id))}>Kirim tes</Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => revealWebhookSecretAction(h.id), h.id)}>Lihat secret</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => rotateWebhookSecretAction(h.id), h.id)}>Ganti secret</Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              disabled={pending}
              onClick={() => {
                if (confirm("Hapus webhook ini? Lead baru tidak akan dikirim ke link ini lagi.")) run(() => deleteWebhookAction(h.id));
              }}
            >
              <Trash2 className="size-4" /> Hapus
            </Button>
          </div>
          <EventToggles value={h.events} disabled={pending} onChange={(events) => run(() => updateWebhookAction(h.id, { events }))} />
          {shown[h.id] ? <Secret value={shown[h.id]} /> : null}
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Pengiriman terakhir</p>
            {h.deliveries.length === 0 ? (
              <p className="text-xs text-muted-foreground">Belum ada.</p>
            ) : (
              <ul className="divide-y rounded-md border text-xs">
                {h.deliveries.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <Badge variant={d.ok ? "secondary" : "outline"}>{d.ok ? `OK ${d.status}` : "Gagal"}</Badge>
                    <span className="text-ink">{EVENT_LABEL[d.event] ?? d.event}</span>
                    <span className="text-muted-foreground">{d.at}</span>
                    {!d.ok && d.error ? <span className="text-destructive">{d.error}{d.attempts > 1 ? ` (dicoba ${d.attempts}x)` : ""}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ))}

      {hooks.length < max ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await createWebhookAction(brandId, url, events);
              if (res.error) toast.error(res.error);
              else {
                toast.success(res.ok);
                setUrl("");
                if (res.secret) setShown((s) => ({ ...s, new: res.secret! }));
              }
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="webhook-url">Link webhook baru</Label>
            <Input id="webhook-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" />
          </div>
          <EventToggles value={events} onChange={setEvents} />
          <Button type="submit" disabled={pending || !url.trim()}>{pending ? "Menyimpan…" : "Tambah webhook"}</Button>
          {shown.new ? <Secret value={shown.new} /> : null}
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">Sudah {max} webhook (batas maksimal).</p>
      )}

      <details className="rounded-lg border p-4 text-sm">
        <summary className="cursor-pointer font-medium text-ink">Cara kirim lead ke Google Sheets</summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-muted-foreground">
          <li>Buka Google Sheets baru, lalu menu Ekstensi → Apps Script.</li>
          <li>Hapus isi editor, tempel kode di bawah, lalu simpan.</li>
          <li>Klik Terapkan → Deployment baru → jenis Aplikasi web. Jalankan sebagai: Saya. Yang memiliki akses: Siapa saja.</li>
          <li>Salin URL aplikasi web (berakhiran /exec), tempel di kolom Link webhook di atas, lalu klik Kirim tes.</li>
        </ol>
        <pre className="mt-3 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs text-ink">{APPS_SCRIPT}</pre>
        <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => copy(APPS_SCRIPT)}>
          <Copy className="size-4" /> Salin kode
        </Button>
      </details>
    </div>
  );
}

const APPS_SCRIPT = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(["Waktu", "Event", "Nama", "WhatsApp", "Email", "Halaman", "UTM source", "UTM campaign", "Isian lain"]);
  }
  var lead = data.lead || {};
  var a = lead.attribution || {};
  var other = (lead.fields || []).map(function (f) { return f.label + ": " + f.value; }).join("; ");
  sheet.appendRow([
    lead.created_at || data.sent_at, data.event, lead.name, lead.phone ? "'" + lead.phone : "",
    lead.email, lead.page ? lead.page.url : "", a.utm_source || "", a.utm_campaign || "", other
  ]);
  return ContentService.createTextOutput("ok");
}`;
