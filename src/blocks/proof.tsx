// Trust blocks: customer testimonials and an FAQ list. Both render plain HTML
// that works without JavaScript (the FAQ uses <details>).
import type { CSSProperties } from "react";
import { Img, boxStyle, type RenderCtx, type Spacing } from "./components";
import type { ImageValue } from "./media";

/* ------------------------------------------------------------ Testimonial */

export type TestimonialItem = {
  image: ImageValue | null;
  name: string;
  /** e.g. "Bandung · beli di Shopee" */
  meta: string;
  rating: number;
  text: string;
};

export type TestimonialProps = Spacing & {
  title: string;
  titleColor: string;
  items: TestimonialItem[];
  layout: "list" | "slider" | "grid";
  /** full = screenshot or product photo on top; avatar = small round photo next to the name. */
  imageStyle: "full" | "avatar";
  cardBg: string;
  textColor: string;
  starColor: string;
  radius: number;
  gap: number;
  anchor: string;
};

export const TESTIMONIAL_DEFAULTS: TestimonialProps = {
  title: "Kata mereka yang sudah beli",
  titleColor: "",
  items: [
    { image: null, name: "Nama pembeli", meta: "Kota · beli di Shopee", rating: 5, text: "Produknya sesuai foto dan kualitasnya bagus. Sudah order kedua kalinya." },
    { image: null, name: "Nama pembeli", meta: "Kota · beli via WhatsApp", rating: 5, text: "Pengiriman cepat, adminnya ramah banget." },
  ],
  layout: "list",
  imageStyle: "full",
  cardBg: "#ffffff",
  textColor: "",
  starColor: "#f59f00",
  radius: 12,
  gap: 12,
  padY: 16,
  padX: 16,
  bg: "",
  anchor: "",
};

function Stars({ n, color }: { n: number; color: string }) {
  const rating = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  if (!rating) return null;
  return (
    <span className="lpb-stars" role="img" aria-label={`${rating} dari 5 bintang`} style={{ color: color || "#f59f00" }}>
      {"★".repeat(rating)}
      <span className="lpb-stars-off">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

export function TestimonialBlock(p: TestimonialProps, ctx: RenderCtx) {
  const items = Array.isArray(p.items) ? p.items : [];
  const layout = p.layout === "slider" || p.layout === "grid" ? p.layout : "list";
  const avatar = p.imageStyle === "avatar";
  const style = { ...boxStyle(p), "--lpb-t-gap": `${p.gap ?? 12}px`, "--lpb-t-r": `${p.radius ?? 12}px` } as CSSProperties;
  const sizes = layout === "list" ? "(max-width: 480px) 100vw, 960px" : "(max-width: 480px) 80vw, 768px";
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={style}>
      {p.title ? (
        <h2 className="lpb-t-title" style={{ color: p.titleColor || undefined }}>
          {p.title}
        </h2>
      ) : null}
      {items.length === 0 && ctx.isEditing ? <div className="lpb-img-ph">Tambahkan testimoni di panel kanan.</div> : null}
      <div className={`lpb-t lpb-t-${layout}`}>
        {items.map((item, i) => (
          <figure key={i} className="lpb-t-card" style={{ background: p.cardBg || undefined, color: p.textColor || undefined }}>
            {!avatar && item.image ? <Img image={item.image} alt={item.name ? `Testimoni ${item.name}` : "Testimoni pembeli"} sizes={sizes} className="lpb-t-img" editing={ctx.isEditing} /> : null}
            <div className="lpb-t-body">
              <Stars n={item.rating} color={p.starColor} />
              {item.text ? <blockquote className="lpb-t-text">{item.text}</blockquote> : null}
              {item.name || item.meta ? (
                <figcaption className="lpb-t-who">
                  {avatar && item.image ? <Img image={item.image} alt="" sizes="96px" className="lpb-t-avatar" editing={ctx.isEditing} /> : null}
                  <span>
                    {item.name ? <b>{item.name}</b> : null}
                    {item.meta ? <span className="lpb-t-meta">{item.meta}</span> : null}
                  </span>
                </figcaption>
              ) : null}
            </div>
          </figure>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- FAQ */

export type FaqItem = { q: string; a: string };

export type FaqProps = Spacing & {
  title: string;
  titleColor: string;
  items: FaqItem[];
  openFirst: boolean;
  style: "lines" | "cards";
  questionColor: string;
  answerColor: string;
  cardBg: string;
  lineColor: string;
  anchor: string;
};

export const FAQ_DEFAULTS: FaqProps = {
  title: "Pertanyaan yang sering ditanyakan",
  titleColor: "",
  items: [
    { q: "Bisa bayar di tempat (COD)?", a: "Bisa. Pilih COD saat checkout di Shopee atau chat admin kami." },
    { q: "Berapa lama pengiriman?", a: "Pulau Jawa 1-3 hari, luar Jawa 3-7 hari kerja." },
  ],
  openFirst: false,
  style: "lines",
  questionColor: "",
  answerColor: "",
  cardBg: "#ffffff",
  lineColor: "#dee2e6",
  padY: 16,
  padX: 16,
  bg: "",
  anchor: "",
};

export function FaqBlock(p: FaqProps, ctx: RenderCtx) {
  const items = (Array.isArray(p.items) ? p.items : []).filter((x) => x && (x.q || x.a));
  const cards = p.style === "cards";
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={{ ...boxStyle(p), "--lpb-faq-line": p.lineColor || "#dee2e6" } as CSSProperties}>
      {p.title ? (
        <h2 className="lpb-t-title" style={{ color: p.titleColor || undefined }}>
          {p.title}
        </h2>
      ) : null}
      {items.length === 0 && ctx.isEditing ? <div className="lpb-img-ph">Tambahkan pertanyaan di panel kanan.</div> : null}
      <div className={cards ? "lpb-faq lpb-faq-cards" : "lpb-faq"}>
        {items.map((item, i) => (
          <details key={i} className="lpb-faq-item" open={(p.openFirst && i === 0) || undefined} style={cards ? { background: p.cardBg || undefined } : undefined}>
            <summary style={{ color: p.questionColor || undefined }}>{item.q}</summary>
            <div className="lpb-faq-a" style={{ color: p.answerColor || undefined }}>
              {String(item.a ?? "")
                .split(/\n{2,}/)
                .map((para, k) => (
                  <p key={k}>{para}</p>
                ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

export const PROOF_CSS = `
.lpb-t-title{margin:0 0 12px;text-align:center;font-size:20px;font-weight:800;line-height:1.25}
.lpb-t{display:flex;flex-direction:column;gap:var(--lpb-t-gap,12px)}
.lpb-t-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.lpb-t-slider{flex-direction:row;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none;overscroll-behavior-x:contain;padding-bottom:4px}
.lpb-t-slider::-webkit-scrollbar{display:none}
.lpb-t-slider .lpb-t-card{flex:0 0 82%;scroll-snap-align:start}
.lpb-t-card{margin:0;border-radius:var(--lpb-t-r,12px);overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08);display:flex;flex-direction:column}
.lpb-t-img{display:block;width:100%;height:auto}
.lpb-t-body{padding:14px;display:flex;flex-direction:column;gap:8px}
.lpb-stars{font-size:16px;letter-spacing:2px;line-height:1}
.lpb-stars-off{opacity:.2}
.lpb-t-text{margin:0;font-size:15px;line-height:1.5}
.lpb-t-who{display:flex;align-items:center;gap:10px;font-size:14px}
.lpb-t-who>span{display:flex;flex-direction:column}
.lpb-t-meta{opacity:.65;font-size:13px}
.lpb-t-avatar{width:40px;height:40px;border-radius:50%;object-fit:cover;flex:none}
.lpb-faq-item{border-bottom:1px solid var(--lpb-faq-line,#dee2e6)}
.lpb-faq-cards{display:flex;flex-direction:column;gap:8px}
.lpb-faq-cards .lpb-faq-item{border:1px solid var(--lpb-faq-line,#dee2e6);border-radius:10px;padding:0 14px}
.lpb-faq-item summary{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:52px;padding:12px 0;font-weight:700;font-size:16px;line-height:1.35;cursor:pointer;list-style:none}
.lpb-faq-item summary::-webkit-details-marker{display:none}
.lpb-faq-item summary::after{content:"+";font-size:24px;font-weight:400;line-height:1;flex:none;transition:transform .2s}
.lpb-faq-item[open] summary::after{transform:rotate(45deg)}
.lpb-faq-a{padding:0 0 14px;font-size:15px;line-height:1.55;opacity:.85}
.lpb-faq-a p{margin:0 0 .6em}
.lpb-faq-a p:last-child{margin:0}
@media (prefers-reduced-motion:reduce){.lpb-faq-item summary::after{transition:none}}
`;
