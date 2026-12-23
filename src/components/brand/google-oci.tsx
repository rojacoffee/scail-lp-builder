"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveGoogleOciAction } from "@/app/actions/tracking";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  brandId: string;
  name: string;
  feed: { url: string; username: string; password: string } | null;
  stats: { gclid: number; iosOnly: number; noId: number };
};

export function GoogleOci({ brandId, name: initialName, feed, stats }: Props) {
  const [name, setName] = useState(initialName);
  const [pending, start] = useTransition();
  const copy = (t: string) => void navigator.clipboard?.writeText(t).then(() => toast.success("Disalin"));
  const save = (n: string, rotate = false) =>
    start(async () => {
      const res = await saveGoogleOciAction(brandId, n, rotate);
      if (res?.error) toast.error(res.error);
      else if (res?.ok) toast.success(res.ok);
    });

  return (
    <div className="space-y-4 text-sm">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(name);
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="oci-name">Nama conversion action di Google Ads</Label>
          <Input id="oci-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Purchase WA" className="w-72" />
        </div>
        <Button type="submit" disabled={pending || !name.trim()}>
          {feed ? "Simpan nama" : "Buat link upload"}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">Harus sama persis dengan nama conversion action (sumber: Import → CRM/file, klik) di Google Ads.</p>

      {feed ? (
        <div className="space-y-2 rounded-lg border p-3">
          {(
            [
              ["URL", feed.url],
              ["Username", feed.username],
              ["Password", feed.password],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex items-center gap-2">
              <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
              <code className="min-w-0 flex-1 break-all rounded bg-muted px-2 py-1 font-mono text-xs">{value}</code>
              <Button size="sm" variant="outline" onClick={() => copy(value)}>
                Salin
              </Button>
            </div>
          ))}
          <p className="pt-1 text-muted-foreground">
            30 hari terakhir: <b className="text-ink">{stats.gclid}</b> order terbayar bisa dikirim ke Google
            {stats.iosOnly ? `, ${stats.iosOnly} hanya punya ID iPhone (gbraid/wbraid, belum dikirim)` : ""}
            {stats.noId ? `, ${stats.noId} bukan dari klik iklan Google` : ""}.
          </p>
          <div className="flex flex-wrap gap-1 pt-1">
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => confirm("Buat password baru? Jadwal upload di Google Ads gagal sampai password-nya diganti juga.") && save(name || initialName, true)}
            >
              Password baru
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              disabled={pending}
              onClick={() => {
                if (!confirm("Matikan upload konversi ke Google Ads?")) return;
                setName("");
                save("");
              }}
            >
              Matikan
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
