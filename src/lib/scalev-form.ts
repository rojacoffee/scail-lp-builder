import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { escapeHtml } from "@/lib/html";

export type OrderFormOptions = {
  title: string;
  buttonText: string;
  accent: string;
  askEmail: boolean;
  /** Strikethrough prices shown next to Scalev's price, keyed "v<variantId>" / "b<bundlePriceOptionId>". Display only. */
  compare?: Record<string, number>;
  /** Courier codes the buyer may pick (e.g. ["jne"]); empty = all couriers of the store. */
  couriers?: string[];
  /** Shipping discount code applied by the form when the rules match (Scalev cannot scope codes by region or fee). */
  shipPromo?: { code: string; max: number; javaOnly: boolean; codFullOnly: boolean } | null;
};

export const JAVA_PROVINCES = ["Banten", "DKI Jakarta", "Jawa Barat", "Jawa Tengah", "DI Yogyakarta", "Jawa Timur"];
const rp = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");

export const DEFAULT_FORM: OrderFormOptions = { title: "Form Pemesanan", buttonText: "Pesan Sekarang", accent: "#16a34a", askEmail: false };

const CSS = `
.sco{padding:28px 16px 36px;font-family:var(--lpb-font,inherit);color:var(--lpb-fg,#111)}
.sco h2{font-size:22px;line-height:1.25;margin:0 0 4px;text-align:center}
.sco-sub{margin:0 0 18px;text-align:center;font-size:14px;opacity:.75}
.sco form{display:grid;gap:18px;background:#fff;color:#111;border:1px solid #e5e7eb;border-radius:16px;padding:18px;box-shadow:0 6px 24px rgba(0,0,0,.06)}
.sco fieldset{border:0;margin:0;padding:0;display:grid;gap:10px;min-width:0}
.sco legend{font-weight:700;font-size:15px;margin-bottom:8px;padding:0}
.sco label.sco-f{display:grid;gap:4px;font-size:13px;font-weight:600;color:#374151}
.sco input[type=text],.sco input[type=tel],.sco input[type=email],.sco select,.sco textarea{width:100%;box-sizing:border-box;font:inherit;font-size:16px;font-weight:400;color:#111;background:#fff;border:1px solid #d1d5db;border-radius:10px;padding:11px 12px;min-height:46px}
.sco textarea{min-height:76px;resize:vertical}
.sco input:focus,.sco select:focus,.sco textarea:focus{outline:2px solid var(--sco-accent);outline-offset:1px;border-color:var(--sco-accent)}
.sco select:disabled{background:#f3f4f6;color:#6b7280}
.sco-item{display:flex;align-items:center;gap:12px;border:1px solid #e5e7eb;border-radius:12px;padding:10px 12px}
.sco-item.sco-on{border-color:var(--sco-accent);background:color-mix(in srgb,var(--sco-accent) 7%,#fff)}
.sco-item-text{flex:1;min-width:0}
.sco-item-name{font-weight:600;font-size:14px;line-height:1.3}
.sco-item-price{font-size:14px;color:#111;font-weight:700;margin-top:2px;display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.sco-item-price s{color:#6b7280;font-weight:400}
.sco-save{font-size:11px;font-weight:700;color:#fff;background:var(--sco-accent);border-radius:999px;padding:2px 7px}
.sco-qty{display:flex;align-items:center;gap:6px}
.sco-qty span{min-width:22px;text-align:center;font-weight:700}
.sco-qty button{width:40px;height:40px;border-radius:10px;border:1px solid #d1d5db;background:#fff;font-size:20px;line-height:1;cursor:pointer;color:#111}
.sco-qty button:disabled{opacity:.35;cursor:default}
.sco-qty button:focus-visible,.sco-loc-list button:focus-visible,.sco-submit:focus-visible{outline:2px solid var(--sco-accent);outline-offset:2px}
.sco-opt{display:flex;align-items:center;gap:10px;border:1px solid #e5e7eb;border-radius:12px;padding:10px 12px;cursor:pointer;font-size:14px;min-height:48px;box-sizing:border-box}
.sco-opt:has(input:checked){border-color:var(--sco-accent);background:color-mix(in srgb,var(--sco-accent) 7%,#fff)}
.sco-opt input{accent-color:var(--sco-accent);width:18px;height:18px;margin:0;flex:none}
.sco-opt img{height:22px;width:auto;max-width:56px;object-fit:contain;flex:none}
.sco-opt span{flex:1;min-width:0}
.sco-opt small{color:#6b7280}
.sco-opt b{white-space:nowrap}
.sco-shipp{display:flex;flex-direction:column;align-items:flex-end;line-height:1.2}
.sco-shipp s{font-size:12px;color:#6b7280}
.sco-shipp b{color:var(--sco-accent)}
.sco-promo{margin:0;font-size:13px;font-weight:600;color:#166534;background:#f0fdf4;border-radius:10px;padding:8px 10px}
.sco-loc{position:relative}
.sco-loc-list{list-style:none;margin:4px 0 0;padding:4px;border:1px solid #d1d5db;border-radius:10px;max-height:240px;overflow:auto;background:#fff}
.sco-loc-list button{display:block;width:100%;text-align:left;font:inherit;font-size:14px;padding:10px;border:0;background:none;border-radius:8px;cursor:pointer;color:#111}
.sco-loc-list button:hover{background:#f3f4f6}
.sco-loc-list .sco-note{padding:8px 10px}
.sco-note{font-size:13px;color:#6b7280;margin:0}
.sco-row{display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:3px 0}
.sco-total{font-weight:800;font-size:17px;border-top:1px dashed #d1d5db;margin-top:6px;padding-top:9px}
.sco-submit{width:100%;min-height:54px;border:0;border-radius:12px;background:var(--sco-accent);color:#fff;font:inherit;font-size:17px;font-weight:800;cursor:pointer}
.sco-submit:disabled{opacity:.6;cursor:default}
.sco-msg{font-size:14px;border-radius:10px;padding:10px 12px;margin:0}
.sco-msg-err{background:#fef2f2;color:#b91c1c}
.sco-msg-ok{background:#f0fdf4;color:#166534}
.sco-link{color:inherit;font-weight:700}
.sco-trust{font-size:12px;color:#6b7280;text-align:center;margin:0}
`;

function readScript(): string {
  try {
    return readFileSync(path.join(process.cwd(), "public/lpb/scalev-checkout.js"), "utf8").replace(/<\/script/gi, "<\\/script");
  } catch {
    return "";
  }
}

const safeColor = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c.trim()) ? c.trim() : DEFAULT_FORM.accent);

/** Markup (+css) of the order form, placed inside the page wrapper. */
export function orderFormHtml(o: OrderFormOptions): { css: string; html: string } {
  const html = `<section id="lpb-order" class="sco" style="--sco-accent:${safeColor(o.accent)}">
<h2>${escapeHtml(o.title || DEFAULT_FORM.title)}</h2>
<p class="sco-sub">Isi data di bawah, ongkir dan total langsung muncul.</p>
<form novalidate><div data-sco-body style="display:contents">
<fieldset><legend>Pilih produk</legend><div data-sco-items style="display:grid;gap:8px"><p class="sco-note">Memuat produk…</p></div></fieldset>
<fieldset><legend>Data penerima</legend>
<label class="sco-f">Nama lengkap<input type="text" name="sco-name" autocomplete="name" required></label>
<label class="sco-f">Nomor WhatsApp<input type="tel" name="sco-phone" autocomplete="tel" inputmode="tel" placeholder="0812xxxxxxx" required></label>
${o.askEmail ? `<label class="sco-f">Email (opsional)<input type="email" name="sco-email" autocomplete="email" inputmode="email"></label>` : ""}
<div class="sco-loc"><label class="sco-f">Kecamatan / Kelurahan<input type="text" data-sco-loc autocomplete="off" placeholder="Ketik min. 3 huruf, contoh: Coblong"></label>
<ul class="sco-loc-list" data-sco-loc-list hidden></ul></div>
<label class="sco-f">Kode pos<select data-sco-postal disabled><option value="">Pilih kecamatan dulu</option></select></label>
<label class="sco-f">Alamat lengkap<textarea name="sco-address" autocomplete="street-address" placeholder="Nama jalan, nomor rumah, RT/RW, patokan" required></textarea></label>
</fieldset>
<fieldset><legend>Pembayaran</legend><div data-sco-pay style="display:grid;gap:8px"></div></fieldset>
<fieldset><legend>Pengiriman</legend><p class="sco-promo" data-sco-promo hidden></p><div data-sco-ship style="display:grid;gap:8px"></div></fieldset>
<fieldset><legend>Ringkasan</legend><div data-sco-sum></div></fieldset>
<p class="sco-msg" data-sco-msg role="alert" hidden></p>
<button type="submit" class="sco-submit" data-sco-submit disabled>${escapeHtml(o.buttonText || DEFAULT_FORM.buttonText)}</button>
<p class="sco-trust">Data kamu hanya dipakai untuk memproses pesanan ini.</p>
</div></form></section>`;
  return { css: CSS, html };
}

/** Script tags for the form; must come last in <body> (Scalev inserts its runtime before the trailing script). */
export function orderFormScripts(o: OrderFormOptions): string {
  const sp = o.shipPromo?.code ? o.shipPromo : null;
  const area = sp?.javaOnly ? " Pulau Jawa" : "";
  const shipPromo = sp
    ? {
        code: sp.code,
        max: sp.max,
        codFullOnly: sp.codFullOnly,
        provinces: sp.javaOnly ? JAVA_PROVINCES : [],
        label: sp.max ? `Potongan ongkir${area}` : `Gratis ongkir${area}`,
        note: sp.max
          ? `Gratis ongkir${area} sampai ${rp(sp.max)}.${sp.codFullOnly ? ` Untuk COD, gratis kalau ongkirnya maksimal ${rp(sp.max)}.` : ""}`
          : `Gratis ongkir${area}.`,
      }
    : null;
  const cfg = JSON.stringify({ buttonText: o.buttonText || DEFAULT_FORM.buttonText, compare: o.compare ?? {}, couriers: o.couriers ?? [], shipPromo }).replace(/</g, "\\u003c");
  return `<script type="application/json" id="lpb-order-config">${cfg}</script>\n<script>${readScript()}</script>`;
}
