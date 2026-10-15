"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { adoptPixelIdsAction, deleteCustomCodeAction, saveCustomCodeAction } from "@/app/actions/tracking";
import type { ScanResult } from "@/lib/tracking";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type Code = { id: string; name: string; position: "HEAD" | "BODY_END"; html: string; active: boolean };

function CodeEditor({ brandId, code, onDone }: { brandId: string; code?: Code; onDone: () => void }) {
  const [name, setName] = useState(code?.name ?? "");
  const [position, setPosition] = useState<Code["position"]>(code?.position ?? "HEAD");
  const [html, setHtml] = useState(code?.html ?? "");
  const [active, setActive] = useState(code?.active ?? true);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<ScanResult | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Nama</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Google Ads tag" />
        </div>
        <div className="space-y-2">
          <Label>Posisi</Label>
          <select value={position} onChange={(e) => setPosition(e.target.value as Code["position"])} className="h-9 w-full rounded-md border bg-card px-3 text-sm">
            <option value="HEAD">Di dalam &lt;head&gt;</option>
            <option value="BODY_END">Sebelum &lt;/body&gt;</option>
          </select>
        </div>
      </div>
      <div className="space-y-2">
        <Label>Kode HTML</Label>
        <Textarea value={html} onChange={(e) => setHtml(e.target.value)} rows={8} className="font-mono text-xs" placeholder="<script>…</script>" spellCheck={false} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={active} onCheckedChange={setActive} /> Aktif
      </label>

      {blocked ? (
        <div className="space-y-3 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
          <p className="font-medium text-ink">Kode ini berisi base code Meta/TikTok Pixel, jadi tidak disimpan sebagai kode kustom.</p>
          <p className="text-muted-foreground">
            Base code selalu membawa PageView sendiri. Kalau ditempel di sini, PageView tercatat dua kali di semua pixel. Pindahkan ID-nya ke pengaturan Pixel di atas.
          </p>
          {blocked.metaIds.length || blocked.tiktokIds.length ? (
            <div className="flex flex-wrap items-center gap-2">
              {blocked.metaIds.map((id) => <Badge key={id} variant="outline">Meta {id}</Badge>)}
              {blocked.tiktokIds.map((id) => <Badge key={id} variant="outline">TikTok {id}</Badge>)}
              <Button
                size="sm"
                onClick={() =>
                  start(async () => {
                    const res = await adoptPixelIdsAction(brandId, blocked.metaIds, blocked.tiktokIds);
                    if (res?.ok) {
                      toast.success(res.ok);
                      onDone();
                    } else if (res?.error) setError(res.error);
                  })
                }
              >
                Pindahkan ke Pixel terstruktur
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="flex gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError("");
              setBlocked(null);
              const res = await saveCustomCodeAction({ brandId, codeId: code?.id, name, position, html, active });
              if (res.error) setError(res.error);
              else if (res.scan?.blocked) setBlocked(res.scan);
              else if (res.ok) {
                if (res.scan?.ga4Ids.length) toast.warning("Kode berisi tag GA4. Pastikan ID-nya tidak sama dengan GA4 di pengaturan Pixel agar tidak dobel.");
                toast.success("Kode tersimpan");
                onDone();
              }
            })
          }
        >
          {pending ? "Menyimpan…" : "Simpan kode"}
        </Button>
        <Button variant="ghost" onClick={onDone}>Batal</Button>
      </div>
    </div>
  );
}

export function CustomCodes({ brandId, codes }: { brandId: string; codes: Code[] }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      {codes.map((c) =>
        editing === c.id ? (
          <CodeEditor key={c.id} brandId={brandId} code={c} onDone={() => setEditing(null)} />
        ) : (
          <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 font-medium text-ink">
                {c.name}
                {!c.active ? <Badge variant="secondary">Nonaktif</Badge> : null}
              </div>
              <div className="text-xs text-muted-foreground">{c.position === "HEAD" ? "<head>" : "sebelum </body>"} · {c.html.length} karakter</div>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditing(c.id)}>Edit</Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => confirm(`Hapus kode "${c.name}"?`) && start(() => deleteCustomCodeAction(brandId, c.id))}
            >
              Hapus
            </Button>
          </div>
        ),
      )}
      {editing === "new" ? (
        <CodeEditor brandId={brandId} onDone={() => setEditing(null)} />
      ) : (
        <Button variant="outline" onClick={() => setEditing("new")}>
          <Plus className="size-4" /> Tambah kode
        </Button>
      )}
    </div>
  );
}
