"use client";

import { useState, useTransition } from "react";
import { useGetPuck } from "@puckeditor/core";
import { Check, Code2, Copy, Download, Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { exportHtmlAction, setAssetExternalUrlAction } from "@/app/actions/export-html";
import type { ExportResult } from "@/lib/export-html";
import type { PageData } from "@/blocks/render";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

function ImageRow({ pageId, img, onSaved }: { pageId: string; img: ExportResult["images"][number]; onSaved: () => void }) {
  const [value, setValue] = useState(img.externalUrl ?? "");
  const [pending, start] = useTransition();
  const dirty = value.trim() !== (img.externalUrl ?? "");
  return (
    <li className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img.preview} alt="" width={44} height={44} className="size-11 shrink-0 rounded border object-cover" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="truncate text-xs text-muted-foreground" title={img.name}>{img.name}</div>
        <div className="flex gap-2">
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="https://cdn.scalev.com/uploads/…"
            aria-label={`Link gambar ${img.name} di builder tujuan`}
            className="h-8 font-mono text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant={dirty ? "default" : "ghost"}
            disabled={!dirty || pending}
            onClick={() =>
              start(async () => {
                const res = await setAssetExternalUrlAction(pageId, img.assetId, value);
                if (res.error) toast.error(res.error);
                else onSaved();
              })
            }
          >
            {pending ? <Loader2 className="size-4 animate-spin" /> : dirty ? "Simpan" : img.externalUrl ? <Check className="size-4 text-success" /> : "Simpan"}
          </Button>
        </div>
      </div>
    </li>
  );
}

/** Static HTML of the current editor content, for pasting into another builder (e.g. Scalev). */
export function ExportHtmlButton({ pageId, fileName }: { pageId: string; fileName: string }) {
  const getPuck = useGetPuck();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [pending, start] = useTransition();

  const run = () =>
    start(async () => {
      const res = await exportHtmlAction(pageId, getPuck().appState.data as unknown as PageData);
      if ("error" in res) {
        toast.error(res.error);
        return;
      }
      setResult(res);
      setOpen(true);
    });

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.html);
      toast.success("HTML disalin");
    } catch {
      toast.error("Gagal menyalin. Pakai tombol Download.");
    }
  };
  const download = () => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([result.html], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Button size="sm" variant="ghost" onClick={run} disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Code2 className="size-4" />} <span className="hidden lg:inline">Export HTML</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Export HTML</DialogTitle>
            <DialogDescription>
              Untuk ditempel di builder lain (misalnya halaman HTML Scalev). Pixel dan tracking LP builder tidak ikut. Klik tombol tetap mengirim event ke pixel yang
              terpasang di builder tujuan.
            </DialogDescription>
          </DialogHeader>
          {result ? (
            <div className="space-y-5">
              {result.warnings.length ? (
                <ul className="space-y-1.5 rounded-md bg-warning/10 px-3 py-2 text-sm text-ink">
                  {result.warnings.map((w) => (
                    <li key={w} className="flex gap-2">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" /> {w}
                    </li>
                  ))}
                </ul>
              ) : null}
              {result.images.length ? (
                <section className="space-y-2">
                  <div>
                    <h3 className="text-sm font-medium text-ink">Link gambar di builder tujuan</h3>
                    <p className="text-xs text-muted-foreground">
                      Scalev hanya menampilkan gambar dari CDN Scalev. Upload gambarnya di Scalev, salin link gambarnya, tempel di sini. Link tersimpan, jadi
                      export berikutnya tidak perlu diisi ulang.
                    </p>
                  </div>
                  <ul className="space-y-2">
                    {result.images.map((img) => (
                      <ImageRow key={img.assetId} pageId={pageId} img={img} onSaved={run} />
                    ))}
                  </ul>
                </section>
              ) : null}
              <section className="space-y-2">
                <h3 className="text-sm font-medium text-ink">HTML ({Math.round(result.html.length / 1024)} KB)</h3>
                <textarea
                  readOnly
                  value={result.html}
                  aria-label="HTML hasil export"
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-40 w-full resize-y rounded-lg border bg-muted/40 p-2 font-mono text-xs"
                />
              </section>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={download}>
              <Download className="size-4" /> Download
            </Button>
            <Button onClick={copy}>
              <Copy className="size-4" /> Salin HTML
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
