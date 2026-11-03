// "Baru beli" notification. The block stores settings only; published pages
// fetch real buyers (imported by the brand, or form leads) from /lpb-sp and
// public/lpb/runtime.js shows them one by one with their real order time.
import type { CSSProperties } from "react";
import type { RenderCtx } from "./components";

export type SocialProofProps = {
  id?: string;
  /** Comma-separated product keywords; empty = all products. */
  productFilter: string;
  source: "all" | "SHOPEE" | "TIKTOK" | "TOKOPEDIA" | "WHATSAPP" | "OFFLINE" | "OTHER";
  includeLeads: boolean;
  maxAgeDays: number;
  buyVerb: string;
  leadVerb: string;
  showSource: boolean;
  showSummary: boolean;
  /** {jumlah} is replaced by the number of buyers in the last 7 days. */
  summaryText: string;
  position: "bottom" | "top";
  showOn: "all" | "mobile" | "desktop";
  firstDelay: number;
  interval: number;
  duration: number;
  maxShows: number;
  bg: string;
  textColor: string;
  accent: string;
};

export const SOCIAL_PROOF_DEFAULTS: Omit<SocialProofProps, "id"> = {
  productFilter: "",
  source: "all",
  includeLeads: false,
  maxAgeDays: 30,
  buyVerb: "baru beli",
  leadVerb: "baru isi form pemesanan",
  showSource: true,
  showSummary: true,
  summaryText: "{jumlah} orang beli dalam 7 hari terakhir",
  position: "bottom",
  showOn: "all",
  firstDelay: 5,
  interval: 12,
  duration: 6,
  maxShows: 6,
  bg: "#ffffff",
  textColor: "#1f2933",
  accent: "#2b8a3e",
};

const clampN = (v: unknown, min: number, max: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : d;
};

/** Settings the runtime needs, nothing else (no buyer data in the page HTML). */
export function socialProofClientConfig(p: SocialProofProps, pageId: string) {
  return {
    p: pageId,
    b: p.id ?? "",
    bv: (p.buyVerb || SOCIAL_PROOF_DEFAULTS.buyVerb).slice(0, 40),
    lv: (p.leadVerb || SOCIAL_PROOF_DEFAULTS.leadVerb).slice(0, 60),
    src: p.showSource !== false,
    sum: p.showSummary !== false ? (p.summaryText || SOCIAL_PROOF_DEFAULTS.summaryText).slice(0, 100) : "",
    pos: p.position === "top" ? "top" : "bottom",
    on: p.showOn === "mobile" || p.showOn === "desktop" ? p.showOn : "all",
    d0: clampN(p.firstDelay, 0, 120, 5),
    gap: clampN(p.interval, 4, 300, 12),
    dur: clampN(p.duration, 2, 30, 6),
    max: clampN(p.maxShows, 1, 50, 6),
  };
}

export function SocialProofBlock(p: SocialProofProps, ctx: RenderCtx) {
  const style = { background: p.bg || "#fff", color: p.textColor || "#1f2933", "--lpb-sp-accent": p.accent || "#2b8a3e" } as CSSProperties;
  if (ctx.isEditing) {
    return (
      <div className="lpb-sp-edit">
        <span className="lpb-sticky-tag">Notifikasi pembeli (melayang di {p.position === "top" ? "atas" : "bawah"} layar). Contoh tampilan:</span>
        <div className="lpb-sp-toast is-on" style={style}>
          <span className="lpb-sp-ava" aria-hidden="true">R</span>
          <span className="lpb-sp-txt">
            <b>Rina S.</b> dari Bandung {p.buyVerb || "baru beli"} <b>{(p.productFilter || "produk kamu").split(",")[0].trim()}</b>
            <small>12 menit lalu{p.showSource !== false ? " · via Shopee" : ""}</small>
          </span>
        </div>
        <span className="lpb-sp-note">Data asli diambil dari menu Lead → Data pembeli{p.includeLeads ? " dan form lead di halaman" : ""}. Kalau belum ada data, notifikasi tidak muncul.</span>
      </div>
    );
  }
  if (!ctx.pageId) return null;
  return <div className="lpb-sp" hidden data-lpb-sp={JSON.stringify(socialProofClientConfig(p, ctx.pageId))} style={style} />;
}

export const SOCIAL_PROOF_CSS = `
.lpb-sp{position:fixed;left:0;right:0;z-index:60;pointer-events:none;display:block!important;background:none!important}
.lpb-sp[hidden]{display:none!important}
.lpb-sp-bottom{bottom:calc(12px + var(--lpb-sp-lift,0px) + env(safe-area-inset-bottom))}
.lpb-sp-top{top:calc(12px + env(safe-area-inset-top))}
.lpb-sp-wrap{max-width:var(--lpb-w,480px);margin:0 auto;padding:0 12px}
.lpb-sp-toast{pointer-events:auto;display:flex;align-items:center;gap:10px;max-width:340px;padding:10px 34px 10px 10px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.18);font:14px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;position:relative;opacity:0;transform:translateY(12px);transition:opacity .3s ease,transform .3s ease}
.lpb-sp-top .lpb-sp-toast{transform:translateY(-12px)}
.lpb-sp-toast.is-on{opacity:1;transform:none}
.lpb-sp-ava{flex:none;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:var(--lpb-sp-accent,#2b8a3e);color:#fff;font-weight:700}
.lpb-sp-txt{min-width:0}
.lpb-sp-txt small{display:block;margin-top:2px;font-size:12px;opacity:.65}
.lpb-sp-x{position:absolute;top:4px;right:4px;width:28px;height:28px;border:0;background:none;color:inherit;opacity:.5;font-size:18px;line-height:1;cursor:pointer;border-radius:50%}
.lpb-sp-x:hover{opacity:.9}
.lpb-sp-edit{border:2px dashed #30afff;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:8px}
.lpb-sp-note{font:12px/1.4 system-ui,sans-serif;color:#495057}
@media (prefers-reduced-motion:reduce){.lpb-sp-toast{transition:none}}
`;
