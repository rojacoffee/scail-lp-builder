"use client";

import "@puckeditor/core/puck.css";
import { Puck, useGetPuck, type Data } from "@puckeditor/core";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CircleAlert, ExternalLink, Globe, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { puckConfig, puckDictionary } from "@/blocks/config";
import { EditorContext } from "@/blocks/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Issue = { blockId: string; blockType: string; label: string; problem: string };
type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";

const VIEWPORTS = [
  { width: 390, height: "auto" as const, label: "HP", icon: "Smartphone" as const },
  { width: 768, height: "auto" as const, label: "Tablet", icon: "Tablet" as const },
  { width: 1280, height: "auto" as const, label: "Desktop", icon: "Monitor" as const },
];

const AUTOSAVE_MS = 2000;

/** Saves the draft now without publishing; the live page does not change. */
function SaveDraftButton({ busy, onSave }: { busy: boolean; onSave: (data: Data) => void }) {
  const getPuck = useGetPuck();
  return (
    <Button size="sm" variant="outline" disabled={busy} onClick={() => onSave(getPuck().appState.data as Data)}>
      <Save className="size-4" /> Simpan draft
    </Button>
  );
}

/** Puck 0.23 renders its header publish action as a <span>; use a real button so it is keyboard reachable. */
function PublishButton({ busy, onPublish }: { busy: boolean; onPublish: (data: Data) => void }) {
  const getPuck = useGetPuck();
  return (
    <Button size="sm" disabled={busy} onClick={() => onPublish(getPuck().appState.data as Data)}>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}
      {busy ? "Publish…" : "Publish"}
    </Button>
  );
}

export function Editor({
  page,
  brand,
  publicUrl,
}: {
  page: { id: string; title: string; status: string; revision: number; data: object; liveVersion: number | null };
  brand: { id: string; slug: string; name: string; defaultWa: string | null; hasPixel: boolean };
  publicUrl: string;
}) {
  const revision = useRef(page.revision);
  const latest = useRef<Data | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<boolean> | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [liveVersion, setLiveVersion] = useState(page.liveVersion);
  const [publishing, setPublishing] = useState(false);
  const [result, setResult] = useState<{ url: string; version: number; issues: Issue[] } | null>(null);

  const save = useCallback(async (): Promise<boolean> => {
    if (inflight.current) await inflight.current;
    const data = latest.current;
    if (!data) return true;
    latest.current = null;
    setSaveState("saving");
    const run = (async () => {
      const res = await fetch(`/api/pages/${page.id}/draft`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data, revision: revision.current }),
      }).catch(() => null);
      if (!res) {
        latest.current ??= data;
        setSaveState("error");
        return false;
      }
      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setSaveState("conflict");
        toast.error(json.error ?? "Konflik penyimpanan");
        return false;
      }
      if (!res.ok) {
        latest.current ??= data;
        setSaveState("error");
        toast.error(json.error ?? "Gagal menyimpan");
        return false;
      }
      revision.current = json.revision;
      setSaveState(latest.current ? "dirty" : "saved");
      return true;
    })();
    inflight.current = run;
    const ok = await run;
    inflight.current = null;
    return ok;
  }, [page.id]);

  const onChange = useCallback(
    (data: Data) => {
      latest.current = data;
      setSaveState((s) => (s === "conflict" ? s : "dirty"));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), AUTOSAVE_MS);
    },
    [save],
  );

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (latest.current || inflight.current) e.preventDefault();
    };
    addEventListener("beforeunload", handler);
    return () => removeEventListener("beforeunload", handler);
  }, []);

  const saveDraft = useCallback(
    async (data: Data) => {
      if (saveState === "conflict") return toast.error("Muat ulang editor dulu sebelum menyimpan.");
      if (timer.current) clearTimeout(timer.current);
      latest.current = data;
      if (await save()) toast.success(liveVersion ? `Draft tersimpan. Halaman live masih versi v${liveVersion} sampai kamu Publish.` : "Draft tersimpan. Halaman belum live sampai kamu Publish.");
    },
    [save, saveState, liveVersion],
  );

  const publish = useCallback(
    async (data: Data) => {
      if (saveState === "conflict") return toast.error("Muat ulang editor dulu sebelum publish.");
      setPublishing(true);
      try {
        if (timer.current) clearTimeout(timer.current);
        latest.current = data;
        if (!(await save())) return;
        const res = await fetch(`/api/pages/${page.id}/publish`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision: revision.current }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) return toast.error(json.error ?? "Gagal publish");
        setLiveVersion(json.version);
        setResult({ url: json.url, version: json.version, issues: json.issues ?? [] });
      } finally {
        setPublishing(false);
      }
    },
    [page.id, save, saveState],
  );

  const status = {
    saved: { icon: <Check className="size-3.5" />, text: "Draft tersimpan", cls: "text-muted-foreground" },
    dirty: { icon: <span className="size-1.5 rounded-full bg-warning" />, text: "Belum tersimpan", cls: "text-muted-foreground" },
    saving: { icon: <Loader2 className="size-3.5 animate-spin" />, text: "Menyimpan…", cls: "text-muted-foreground" },
    error: { icon: <CircleAlert className="size-3.5" />, text: "Gagal menyimpan, coba lagi", cls: "text-destructive" },
    conflict: { icon: <CircleAlert className="size-3.5" />, text: "Diubah di tempat lain, muat ulang", cls: "text-destructive" },
  }[saveState];

  return (
    <EditorContext.Provider value={{ brandId: brand.id, defaultWa: brand.defaultWa }}>
      <div className="h-dvh">
        <Puck
          config={puckConfig}
          data={page.data as Data}
          onChange={onChange}
          onPublish={publish}
          metadata={{ defaultWa: brand.defaultWa }}
          dictionary={puckDictionary}
          viewports={VIEWPORTS}
          iframe={{ enabled: true }}
          ui={{ viewports: { current: { width: VIEWPORTS[0].width, height: "auto" }, controlsVisible: true, options: VIEWPORTS } }}
          headerTitle={page.title}
          height="100dvh"
          overrides={{
            headerActions: () => (
              <div className="flex items-center gap-2">
                <Link
                  href={`/app/b/${brand.slug}`}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ArrowLeft className="size-3.5" /> {brand.name}
                </Link>
                <span className={`hidden items-center gap-1.5 text-xs sm:inline-flex ${status.cls}`}>
                  {status.icon} {status.text}
                </span>
                {saveState === "error" ? (
                  <Button size="sm" variant="outline" onClick={() => void save()}>
                    Simpan ulang
                  </Button>
                ) : null}
                {liveVersion ? (
                  <a href={publicUrl} target="_blank" rel="noopener" className="hidden items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground md:inline-flex">
                    Live v{liveVersion} <ExternalLink className="size-3" />
                  </a>
                ) : null}
                <SaveDraftButton busy={publishing || saveState === "saving"} onSave={saveDraft} />
                <PublishButton busy={publishing} onPublish={publish} />
              </div>
            ),
          }}
        />
      </div>

      <Dialog open={!!result} onOpenChange={(o) => !o && setResult(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Versi {result?.version} sudah live</DialogTitle>
            <DialogDescription>
              <a href={result?.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-ink underline">
                {result?.url.replace(/^https?:\/\//, "")} <ExternalLink className="size-3.5" />
              </a>
            </DialogDescription>
          </DialogHeader>
          {result && result.issues.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">Cek tracking: {result.issues.length} hal perlu dilihat</p>
              <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
                {result.issues.map((i, n) => (
                  <li key={n} className="flex gap-2 rounded-md bg-warning/15 px-3 py-2">
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                    <span>
                      <span className="font-medium">{i.label}</span>: {i.problem}
                    </span>
                  </li>
                ))}
              </ul>
              {!brand.hasPixel ? null : <p className="text-xs text-muted-foreground">Halaman tetap live. Perbaiki lalu publish ulang bila perlu.</p>}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {brand.hasPixel ? "Semua tombol punya tujuan dan event pixel." : "Brand ini belum punya Pixel. Isi di tab Pixel & kode supaya event tercatat."}
            </p>
          )}
          <DialogFooter>
            <Button onClick={() => setResult(null)}>Lanjut edit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </EditorContext.Provider>
  );
}
