"use client";

// Custom Puck fields: image picker (upload + library), color, and ButtonAction.
// They read the current brand from EditorContext, which the editor page provides
// around <Puck>. Fields render in the host document, not the canvas iframe.
import { AutoField, FieldLabel, type CustomField } from "@puckeditor/core";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DEFAULT_ACTION,
  META_EVENTS,
  TIKTOK_EVENTS,
  withActionDefaults,
  type ButtonAction,
} from "./action";
import type { ImageValue } from "./media";

export type EditorCtx = { brandId: string; defaultWa: string | null };
export const EditorContext = createContext<EditorCtx>({ brandId: "", defaultWa: null });

const S = {
  stack: { display: "flex", flexDirection: "column", gap: 8 } as const,
  row: { display: "flex", gap: 6, flexWrap: "wrap" } as const,
  btn: {
    font: "500 12px/1.4 var(--font-scail-sans), sans-serif",
    minHeight: 44,
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid var(--input)",
    background: "var(--card)",
    color: "var(--foreground)",
    cursor: "pointer",
  } as const,
  btnPrimary: {
    font: "600 12px/1.4 var(--font-scail-sans), sans-serif",
    minHeight: 44,
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid var(--primary)",
    background: "var(--primary)",
    color: "var(--primary-foreground)",
    cursor: "pointer",
  } as const,
  hint: { font: "12px/1.5 var(--font-scail-sans), sans-serif", color: "var(--muted-foreground)", margin: 0 } as const,
  error: { font: "12px/1.5 var(--font-scail-sans), sans-serif", color: "var(--destructive)", margin: 0 } as const,
  box: { border: "1px solid var(--border)", borderRadius: 10, padding: 12, background: "var(--background)" } as const,
};

/* ------------------------------------------------------------- Image field */

type AssetRow = {
  id: string;
  originalName: string;
  width: number | null;
  height: number | null;
  variants: Record<string, string>;
  src: string;
};

async function imageFromLink(brandId: string, link: string): Promise<ImageValue> {
  const res = await fetch(`/api/brands/${brandId}/assets?url=${encodeURIComponent(link)}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Link tidak bisa dipakai");
  return json.image as ImageValue;
}

/** Full address of a stored image, so it can be copied and pasted elsewhere. */
function absoluteSrc(src: string): string {
  return /^https?:\/\//i.test(src) ? src : `${window.location.origin}${src}`;
}

async function uploadFile(brandId: string, file: File): Promise<ImageValue> {
  const body = new FormData();
  body.set("file", file);
  const res = await fetch(`/api/brands/${brandId}/assets`, { method: "POST", body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Upload gagal");
  return json.image as ImageValue;
}

function AssetLibrary({ brandId, onPick, onClose }: { brandId: string; onPick: (v: ImageValue) => void; onClose: () => void }) {
  const [rows, setRows] = useState<AssetRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    async (query: string, after: string | null) => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ ...(query ? { q: query } : {}), ...(after ? { cursor: after } : {}) });
        const j = await (await fetch(`/api/brands/${brandId}/assets?${params}`)).json();
        setRows((prev) => (after ? [...prev, ...(j.assets ?? [])] : (j.assets ?? [])));
        setCursor(j.nextCursor ?? null);
        setTotal(j.total ?? null);
      } catch {
        setError("Gagal memuat library");
      } finally {
        setLoading(false);
      }
    },
    [brandId],
  );

  // Debounced search; also the first load.
  useEffect(() => {
    const t = setTimeout(() => void load(q.trim(), null), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, load]);

  const dialogRef = useRef<HTMLDivElement>(null);
  // Parents pass a new onClose each render; read it through a ref so the effect runs once.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  // Captured during the first render, before the search box's autoFocus moves focus.
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  // Modal focus: Tab cycles inside the dialog, Escape closes, focus returns to the opener.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input, [href], [tabindex]:not([tabindex='-1'])")];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = dialogRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      // After unmount, once the overlay is gone.
      requestAnimationFrame(() => opener?.focus?.());
    };
  }, [opener]);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Library gambar"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(11,37,64,.45)", display: "grid", placeItems: "center", padding: 16 }}
    >
      <div className="asset-library-panel">
        <div className="asset-library-header">
          <strong style={{ font: "600 14px system-ui", flex: "none" }}>Library gambar</strong>
          <span style={{ font: "12px system-ui", color: "var(--muted-foreground)", flex: "none" }}>{total != null ? `${total.toLocaleString("id-ID")} gambar` : ""}</span>
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama file…"
            aria-label="Cari gambar"
            className="asset-library-search"
          />
          <button type="button" style={S.btn} onClick={onClose}>
            Tutup
          </button>
        </div>
        <div style={{ overflowY: "auto", padding: 14 }}>
          {error ? <p style={S.error}>{error}</p> : null}
          {!loading && rows.length === 0 ? <p style={S.hint}>{q ? "Tidak ada gambar yang cocok." : "Belum ada gambar di brand ini."}</p> : null}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(150px, 100%), 1fr))", gap: 10 }}>
            {rows.map((a) => (
              <button
                key={a.id}
                type="button"
                title={a.originalName}
                onClick={() => onPick({ assetId: a.id, src: a.src, variants: a.variants, width: a.width, height: a.height })}
                style={{ padding: 0, border: "1px solid var(--border)", borderRadius: 10, background: "var(--card)", cursor: "pointer", textAlign: "left", overflow: "hidden" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.variants["480"] || a.src} alt="" loading="lazy" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", display: "block", background: "var(--muted)" }} />
                <span style={{ display: "block", padding: "8px", font: "12px/1.4 system-ui", color: "var(--foreground)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {a.originalName}
                </span>
                <span style={{ display: "block", padding: "0 8px 8px", font: "11px system-ui", color: "var(--muted-foreground)" }}>
                  {a.width}×{a.height}
                </span>
              </button>
            ))}
          </div>
          {cursor ? (
            <div style={{ textAlign: "center", marginTop: 14 }}>
              <button type="button" style={S.btn} disabled={loading} onClick={() => void load(q.trim(), cursor)}>
                {loading ? "Memuat…" : "Muat lagi"}
              </button>
            </div>
          ) : loading && rows.length === 0 ? (
            <p style={S.hint}>Memuat…</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ImagePicker({ value, onChange, label }: { value: ImageValue | null; onChange: (v: ImageValue | null) => void; label: string }) {
  const { brandId } = useContext(EditorContext);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);

  const applyLink = async () => {
    if (!link.trim()) return;
    setBusy(true);
    setError("");
    try {
      onChange(await imageFromLink(brandId, link));
      setLink("");
      setLinkOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Link tidak bisa dipakai");
    } finally {
      setBusy(false);
    }
  };
  const copyLink = async () => {
    if (!value?.src) return;
    try {
      await navigator.clipboard.writeText(absoluteSrc(value.src));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Tidak bisa menyalin. Pilih teks link lalu salin manual.");
    }
  };

  const onFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setBusy(true);
      setError("");
      try {
        onChange(await uploadFile(brandId, file));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload gagal");
      } finally {
        setBusy(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [brandId, onChange],
  );

  return (
    <FieldLabel label={label} el="div">
      <div style={S.stack}>
        {value?.src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value.variants?.["480"] || value.src} alt="" style={{ width: "100%", borderRadius: 8, border: "1px solid var(--border)", maxHeight: 220, objectFit: "contain", background: "var(--muted)" }} />
        ) : null}
        <div style={S.row}>
          <button type="button" style={S.btnPrimary} disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? "Mengupload…" : value?.src ? "Ganti gambar" : "Upload gambar"}
          </button>
          <button type="button" style={S.btn} onClick={() => setLibraryOpen((o) => !o)}>
            Pilih dari library
          </button>
          <button type="button" style={S.btn} onClick={() => setLinkOpen((o) => !o)}>
            Pakai link
          </button>
          {value?.src ? (
            <button type="button" style={S.btn} onClick={() => onChange(null)}>
              Hapus
            </button>
          ) : null}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          hidden
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        {linkOpen ? (
          <div style={{ display: "flex", gap: 6 }}>
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void applyLink();
                }
              }}
              placeholder="Tempel link gambar dari library"
              aria-label="Link gambar"
              autoFocus
              style={{ ...S.btn, flex: 1, minWidth: 0, cursor: "text" }}
            />
            <button type="button" style={S.btnPrimary} disabled={busy || !link.trim()} onClick={() => void applyLink()}>
              Pakai
            </button>
          </div>
        ) : null}
        {value?.src ? (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input
              readOnly
              value={absoluteSrc(value.src)}
              aria-label="Link gambar ini"
              onFocus={(e) => e.currentTarget.select()}
              style={{ ...S.btn, flex: 1, minWidth: 0, minHeight: 36, fontFamily: "var(--font-scail-mono, monospace)", fontSize: 11, cursor: "text" }}
            />
            <button type="button" style={{ ...S.btn, minHeight: 36 }} onClick={() => void copyLink()}>
              {copied ? "Tersalin" : "Salin link"}
            </button>
          </div>
        ) : null}
        <p style={S.hint}>JPG/PNG/WebP, maks 15 MB. Otomatis dikompres ke WebP. Link gambar dari library brand ini bisa ditempel lewat Pakai link.</p>
        {error ? <p style={S.error}>{error}</p> : null}
        {libraryOpen
          ? createPortal(
              // Portal: the Puck sidebar would otherwise clip a fixed overlay.
              <AssetLibrary
                brandId={brandId}
                onClose={() => setLibraryOpen(false)}
                onPick={(v) => {
                  onChange(v);
                  setLibraryOpen(false);
                }}
              />,
              document.body,
            )
          : null}
      </div>
    </FieldLabel>
  );
}

export function imageField(label: string): CustomField<ImageValue | null> {
  return {
    type: "custom",
    label,
    render: ({ value, onChange, field }) => (
      <ImagePicker value={value ?? null} onChange={onChange} label={field.label ?? label} />
    ),
  };
}

/* ------------------------------------------------------------- Color field */

function ColorInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
  return (
    <FieldLabel label={label} el="div">
      <div style={{ ...S.row, alignItems: "center", flexWrap: "nowrap" }}>
        <input
          type="color"
          value={hex}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          style={{ width: 44, height: 44, padding: 2, border: "1px solid var(--input)", borderRadius: 8, background: "var(--card)", flex: "none" }}
        />
        <input
          type="text"
          value={value ?? ""}
          placeholder="#ffffff atau kosong"
          onChange={(e) => onChange(e.target.value.trim())}
          aria-label={`Kode warna ${label}`}
          style={{ flex: 1, minWidth: 0, minHeight: 44, padding: "8px 10px", border: "1px solid var(--input)", borderRadius: 8, background: "var(--card)", color: "var(--foreground)", font: "13px system-ui" }}
        />
        {value ? (
          <button type="button" style={S.btn} onClick={() => onChange("")} title="Kosongkan">
            ×
          </button>
        ) : null}
      </div>
    </FieldLabel>
  );
}

export function colorField(label: string): CustomField<string> {
  return {
    type: "custom",
    label,
    render: ({ value, onChange, field }) => <ColorInput value={value ?? ""} onChange={onChange} label={field.label ?? label} />,
  };
}

/* ------------------------------------------------------------ Action field */

const opt = (value: string, label: string) => ({ value, label });

function ActionEditor({ value, onChange, label }: { value: Partial<ButtonAction>; onChange: (v: ButtonAction) => void; label: string }) {
  const { defaultWa } = useContext(EditorContext);
  const a = withActionDefaults(value);
  const set = <K extends keyof ButtonAction>(key: K, v: ButtonAction[K]) => onChange({ ...a, [key]: v });
  const sub = (title: string) => (
    <p style={{ font: "600 12px/1.4 system-ui", color: "var(--foreground)", margin: "8px 0 0" }}>{title}</p>
  );

  return (
    <FieldLabel label={label} el="div">
      <div style={{ ...S.box, ...S.stack }}>
        {sub("Tujuan klik")}
        <AutoField
          field={{
            type: "select",
            options: [opt("url", "Buka link"), opt("whatsapp", "Chat WhatsApp"), opt("scroll", "Scroll ke bagian halaman"), opt("none", "Tidak bisa diklik")],
          }}
          value={a.type}
          onChange={(v) => set("type", v)}
        />
        {a.type === "url" ? (
          <>
            <AutoField field={{ type: "text", placeholder: "https://shopee.co.id/…" }} value={a.url} onChange={(v) => set("url", v)} />
            <label style={{ ...S.row, alignItems: "center", font: "12px system-ui" }}>
              <input type="checkbox" checked={a.openInApp} onChange={(e) => set("openInApp", e.target.checked)} />
              Buka di app marketplace
            </label>
            <p style={S.hint}>
              Shopee otomatis diubah ke link app. Untuk Tokopedia dan TikTok Shop, pakai link dari tombol &quot;Bagikan&quot; di aplikasinya (tokopedia.link /
              vt.tiktok.com), link itu sudah membuka app.
            </p>
            <label style={{ ...S.row, alignItems: "center", font: "12px system-ui" }}>
              <input type="checkbox" checked={a.forwardUtm} onChange={(e) => set("forwardUtm", e.target.checked)} />
              Teruskan UTM &amp; fbclid ke link
            </label>
            <label style={{ ...S.row, alignItems: "center", font: "12px system-ui" }}>
              <input type="checkbox" checked={a.newTab} onChange={(e) => set("newTab", e.target.checked)} />
              Buka di tab baru
            </label>
          </>
        ) : null}
        {a.type === "whatsapp" ? (
          <>
            <AutoField
              field={{ type: "text", placeholder: defaultWa ? `Kosong = nomor brand (${defaultWa})` : "08xxxxxxxxxx" }}
              value={a.waNumber}
              onChange={(v) => set("waNumber", v)}
            />
            <AutoField field={{ type: "textarea", placeholder: "Halo, saya mau pesan…" }} value={a.waMessage} onChange={(v) => set("waMessage", v)} />
          </>
        ) : null}
        {a.type === "scroll" ? (
          <>
            <AutoField field={{ type: "text", placeholder: "id-bagian, mis. promo" }} value={a.targetAnchor} onChange={(v) => set("targetAnchor", v)} />
            <p style={S.hint}>Isi &quot;ID anchor&quot; yang sama di block tujuan.</p>
          </>
        ) : null}

        {a.type !== "none" ? (
          <>
            {sub("Event saat diklik")}
            <FieldLabel label="Meta Pixel" el="div">
              <AutoField
                field={{
                  type: "select",
                  options: [opt("", "Tidak ada"), ...META_EVENTS.map((e) => opt(e, e)), opt("custom", "Event custom…")],
                }}
                value={a.metaEvent}
                onChange={(v) => set("metaEvent", v)}
              />
            </FieldLabel>
            {a.metaEvent === "custom" ? (
              <AutoField
                field={{ type: "text", placeholder: "Nama event custom, mis. KlikShopee" }}
                value={a.metaCustomEvent}
                onChange={(v) => set("metaCustomEvent", String(v).replace(/[^A-Za-z0-9_]/g, ""))}
              />
            ) : null}
            <FieldLabel label="TikTok Pixel" el="div">
              <AutoField
                field={{
                  type: "select",
                  options: [opt("auto", "Otomatis (padanan Meta)"), opt("", "Tidak ada"), ...TIKTOK_EVENTS.map((e) => opt(e, e))],
                }}
                value={a.tiktokEvent}
                onChange={(v) => set("tiktokEvent", v)}
              />
            </FieldLabel>
            <FieldLabel label="Event GA4 (opsional)" el="div">
              <AutoField field={{ type: "text", placeholder: "mis. click_shopee" }} value={a.ga4Event} onChange={(v) => set("ga4Event", v)} />
            </FieldLabel>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <FieldLabel label="Nilai (Rp)" el="div">
                <AutoField
                  field={{ type: "number", min: 0, placeholder: "opsional" }}
                  value={a.value ?? undefined}
                  onChange={(v: unknown) => set("value", v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? null : Number(v))}
                />
              </FieldLabel>
              <FieldLabel label="Nama konten" el="div">
                <AutoField field={{ type: "text", placeholder: "opsional" }} value={a.contentName} onChange={(v) => set("contentName", v)} />
              </FieldLabel>
            </div>
            <FieldLabel label="Nama di analytics" el="div">
              <AutoField field={{ type: "text", placeholder: "Kosong = pakai label tombol" }} value={a.trackingLabel} onChange={(v) => set("trackingLabel", v)} />
            </FieldLabel>
          </>
        ) : null}
      </div>
    </FieldLabel>
  );
}

export function actionField(label = "Aksi tombol"): CustomField<Partial<ButtonAction>> {
  return {
    type: "custom",
    label,
    render: ({ value, onChange, field }) => (
      <ActionEditor value={value ?? DEFAULT_ACTION} onChange={onChange} label={field.label ?? label} />
    ),
  };
}
