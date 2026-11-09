// Block renders. Pure functions of props (no hooks, no browser APIs) so the
// same code renders inside the Puck editor and to static HTML for published
// pages (src/blocks/render.tsx). Interactivity lives in public/lpb/runtime.js.
import type { CSSProperties, ReactNode } from "react";
import { actionAttrs, galleryItemLabel, productImageLabel, type ButtonAction } from "./action";
import { BUTTON_ICONS, brandLogoSrc, type IconStyle } from "./icons";
import { isImage, safeUrl, srcSet, type ImageValue } from "./media";

export type RenderCtx = {
  isEditing: boolean;
  defaultWa: string | null;
  /** Set when rendering a published page; forms post it back. */
  pageId?: string;
};

export type Spacing = { padY: number; padX: number; bg: string };

export function boxStyle(s: Partial<Spacing>): CSSProperties {
  return {
    paddingTop: s.padY ?? 0,
    paddingBottom: s.padY ?? 0,
    paddingLeft: s.padX ?? 0,
    paddingRight: s.padX ?? 0,
    background: s.bg || undefined,
  };
}

// Above 480px the page column stays narrow, and most PC screens are 1x, so the browser
// would pick the 480px file and photos look soft. Ask for twice the width there.
const desk = (px: number) => `${Math.round(px * 2)}px`;

export function Img({
  image,
  alt,
  sizes = `(max-width: 480px) 100vw, ${desk(480)}`,
  className,
  style,
  eager,
  editing,
}: {
  image: ImageValue | null | undefined;
  alt: string;
  sizes?: string;
  className?: string;
  style?: CSSProperties;
  eager?: boolean;
  editing: boolean;
}) {
  if (!isImage(image)) {
    // Published pages skip empty images; the editor shows where one belongs.
    return editing ? <div className="lpb-img-ph">Belum ada gambar. Pilih atau upload gambar di panel kanan.</div> : null;
  }
  return (
    // Published pages are plain HTML, so next/image is not used here.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.src}
      srcSet={srcSet(image)}
      sizes={sizes}
      width={image.width ?? undefined}
      height={image.height ?? undefined}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={className}
      style={style}
    />
  );
}

/* ------------------------------------------------------------------ Image */

export type ImageBlockProps = Spacing & {
  image: ImageValue | null;
  alt: string;
  radius: number;
  anchor: string;
  clickable: boolean;
  action: Partial<ButtonAction>;
  eager: boolean;
};

export function ImageBlock(p: ImageBlockProps, ctx: RenderCtx) {
  const img = (
    <Img image={p.image} alt={p.alt} eager={p.eager} style={{ borderRadius: p.radius || undefined }} editing={ctx.isEditing} />
  );
  const attrs = p.clickable ? actionAttrs(p.action, p.alt || "gambar", ctx.defaultWa) : {};
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)}>
      {p.clickable && attrs.href ? (
        <a className="lpb-img" {...attrs}>
          {img}
        </a>
      ) : (
        <div className="lpb-img">{img}</div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- Button */

export type ButtonStyle = {
  label: string;
  subLabel: string;
  icon: string;
  iconStyle?: IconStyle;
  iconImage: ImageValue | null;
  bgColor: string;
  textColor: string;
  borderColor: string;
  radius: number;
  size: "sm" | "md" | "lg";
  fullWidth: boolean;
  pulse: boolean;
  shadow: boolean;
};

export type ButtonItem = ButtonStyle & { action: Partial<ButtonAction> };

export function ButtonEl({ b, ctx }: { b: ButtonItem; ctx: RenderCtx }) {
  const attrs = actionAttrs(b.action, b.label, ctx.defaultWa);
  const logo = brandLogoSrc(b.icon, b.iconStyle, b.bgColor || "#ee4d2d");
  const iconSrc = isImage(b.iconImage) ? b.iconImage.src : logo;
  const icon = iconSrc ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="lpb-ico" src={iconSrc} alt="" aria-hidden="true" />
  ) : (
    BUTTON_ICONS[b.icon]?.svg ?? null
  );
  const style: CSSProperties = {
    background: b.bgColor || "#ee4d2d",
    color: b.textColor || "#fff",
    borderRadius: b.radius ?? 10,
    border: b.borderColor ? `2px solid ${b.borderColor}` : undefined,
    boxShadow: b.shadow ? "0 6px 16px rgba(0,0,0,.18)" : undefined,
  };
  const className = [
    "lpb-btn",
    `lpb-btn-${b.size || "md"}`,
    b.fullWidth === false ? "lpb-btn-auto" : "",
    b.pulse ? "lpb-pulse" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const body = (
    <>
      {icon}
      <span className="lpb-btn-text">
        <span>{b.label || "Tombol"}</span>
        {b.subLabel ? <span className="lpb-btn-sub">{b.subLabel}</span> : null}
      </span>
    </>
  );
  // Without a destination, render a non-link so editors notice the missing URL.
  if (!attrs.href) {
    return (
      <span className={className} style={{ ...style, opacity: ctx.isEditing ? 0.75 : 1 }}>
        {body}
      </span>
    );
  }
  return (
    <a className={className} style={style} {...attrs}>
      {body}
    </a>
  );
}

export type ButtonBlockProps = Spacing & ButtonItem & { anchor: string };

export function ButtonBlock(p: ButtonBlockProps, ctx: RenderCtx) {
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)}>
      <ButtonEl b={p} ctx={ctx} />
    </div>
  );
}

/* ----------------------------------------------------------- Button stack */

export type ButtonStackProps = Spacing & { gap: number; buttons: ButtonItem[]; anchor: string };

export function ButtonStackBlock(p: ButtonStackProps, ctx: RenderCtx) {
  return (
    <div className="lpb-block lpb-stack" id={p.anchor || undefined} style={{ ...boxStyle(p), gap: p.gap ?? 12 }}>
      {(p.buttons ?? []).map((b, i) => (
        <ButtonEl key={i} b={b} ctx={ctx} />
      ))}
    </div>
  );
}

/* ----------------------------------------------------------- Product grid */

export type ProductItem = {
  image: ImageValue | null;
  name: string;
  price: string;
  strikePrice: string;
  badge: string;
  buttonLabel: string;
  action: Partial<ButtonAction>;
};

export type ProductGridProps = Spacing & {
  columns: 1 | 2;
  gap: number;
  cardRadius: number;
  nameColor: string;
  priceColor: string;
  badgeBg: string;
  badgeColor: string;
  button: ButtonStyle;
  /** Product photos open the product's link and fire its event too (off by default). */
  imageClickable: boolean;
  /** Where a lone last product sits when a 2-column grid has an odd count. */
  oddLast?: "left" | "center" | "full";
  /** Text size of product names and prices; missing = "m" (the original size). */
  nameSize?: "s" | "m" | "l";
  priceSize?: "s" | "m" | "l";
  /** Cut long product names after this many lines with "…"; missing or "0" = no limit. */
  nameLines?: "0" | "1" | "2" | "3";
  products: ProductItem[];
  anchor: string;
};

export function ProductGridBlock(p: ProductGridProps, ctx: RenderCtx) {
  const cols = p.columns === 1 ? 1 : 2;
  const mediaAttrs = (item: ProductGridProps["products"][number]) =>
    p.imageClickable ? actionAttrs({ ...item.action, trackingLabel: productImageLabel(item.action, item.name) }, item.name, ctx.defaultWa) : {};
  return (
    <div
      className={[
        "lpb-block lpb-grid",
        cols === 2 && (p.oddLast === "center" || p.oddLast === "full") ? `lpb-grid-odd-${p.oddLast}` : "",
        p.nameSize === "s" || p.nameSize === "l" ? `lpb-name-${p.nameSize}` : "",
        p.priceSize === "s" || p.priceSize === "l" ? `lpb-price-${p.priceSize}` : "",
        ["1", "2", "3"].includes(String(p.nameLines)) ? "lpb-name-clamp" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      id={p.anchor || undefined}
      style={
        {
          ...boxStyle(p),
          gap: p.gap ?? 16,
          "--lpb-gap": `${p.gap ?? 16}px`,
          "--lpb-cols": cols,
          "--lpb-card-r": `${p.cardRadius ?? 0}px`,
          ...(["1", "2", "3"].includes(String(p.nameLines)) ? { "--lpb-name-lines": Number(p.nameLines) } : {}),
        } as CSSProperties
      }
    >
      {(p.products ?? []).map((item, i) => {
        const media = mediaAttrs(item);
        // The photo takes the product's own link and event when the grid allows it.
        const Media = media.href ? "a" : "div";
        return (
        <div className="lpb-card" key={i}>
          <Media className="lpb-card-media" {...(media.href ? media : {})}>
            <Img
              image={item.image}
              alt={item.name}
              editing={ctx.isEditing}
              className="lpb-card-img"
              sizes={cols === 2 ? `(max-width: 480px) 50vw, ${desk(240)}` : `(max-width: 480px) 100vw, ${desk(480)}`}
            />
            {item.badge ? (
              <span className="lpb-card-badge" style={{ background: p.badgeBg || "#e03131", color: p.badgeColor || "#fff" }}>
                {item.badge}
              </span>
            ) : null}
          </Media>
          {item.name ? (
            <div className="lpb-card-name" style={{ color: p.nameColor || undefined }} title={item.name}>
              {item.name}
            </div>
          ) : null}
          {item.price || item.strikePrice ? (
            <div className="lpb-card-price" style={{ color: p.priceColor || undefined }}>
              {item.strikePrice ? <span className="lpb-card-strike">{item.strikePrice}</span> : null}
              {item.price ? <span className="lpb-card-now">{item.price}</span> : null}
            </div>
          ) : null}
          <ButtonEl
            b={{
              ...p.button,
              label: item.buttonLabel || p.button?.label || "Beli",
              action: { ...item.action, contentName: item.action?.contentName || item.name },
            }}
            ctx={ctx}
          />
        </div>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------- Heading/Text */

export type HeadingProps = Spacing & {
  text: string;
  level: "h1" | "h2" | "h3";
  align: "left" | "center" | "right";
  color: string;
  size: number;
  weight: "500" | "700" | "800";
  anchor: string;
};

export function HeadingBlock(p: HeadingProps) {
  // Saved data is not trusted to hold a valid tag name.
  const Tag = p.level === "h1" || p.level === "h3" ? p.level : "h2";
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)}>
      <Tag
        className="lpb-h"
        style={{ textAlign: p.align, color: p.color || undefined, fontSize: p.size || undefined, fontWeight: Number(p.weight || 700) }}
      >
        {p.text}
      </Tag>
    </div>
  );
}

function inlineBold(line: string): ReactNode[] {
  return line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  );
}

export type TextProps = Spacing & {
  text: string;
  align: "left" | "center" | "right";
  color: string;
  size: number;
  anchor: string;
};

/** Plain text with blank-line paragraphs and **bold**; avoids Puck richtext (issue #1859). */
export function TextBlock(p: TextProps) {
  const paragraphs = (p.text || "").split(/\n{2,}/);
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)}>
      <div className="lpb-text" style={{ textAlign: p.align, color: p.color || undefined, fontSize: p.size || undefined }}>
        {paragraphs.map((para, i) => (
          <p key={i}>
            {para.split("\n").map((line, j, arr) => (
              <span key={j}>
                {inlineBold(line)}
                {j < arr.length - 1 ? <br /> : null}
              </span>
            ))}
          </p>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Spacer */

export type SpacerProps = { height: number; line: boolean; lineColor: string; bg: string; padX: number };

export function SpacerBlock(p: SpacerProps) {
  return (
    <div
      className="lpb-block"
      style={{ height: p.height ?? 24, background: p.bg || undefined, display: "flex", alignItems: "center", padding: `0 ${p.padX ?? 0}px` }}
    >
      {p.line ? <hr className="lpb-divider" style={{ width: "100%", borderTop: `1px solid ${p.lineColor || "#ddd"}` }} /> : null}
    </div>
  );
}

/* ------------------------------------------------------------- Logo strip */

export type LogoStripProps = Spacing & {
  title: string;
  titleColor: string;
  columns: number;
  gap: number;
  logos: { image: ImageValue | null; alt: string; url: string }[];
  anchor: string;
};

export function LogoStripBlock(p: LogoStripProps, ctx: RenderCtx) {
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)}>
      {p.title ? (
        <p className="lpb-logos-title" style={{ color: p.titleColor || undefined }}>
          {p.title}
        </p>
      ) : null}
      <div className="lpb-logos" style={{ gap: p.gap ?? 12, "--lpb-cols": p.columns || 4 } as CSSProperties}>
        {(p.logos ?? []).map((logo, i) => {
          const img = <Img image={logo.image} alt={logo.alt} sizes="120px" editing={ctx.isEditing} />;
          const href = safeUrl(logo.url);
          return href ? (
            <a key={i} href={href} target="_blank" rel="noopener" data-lpb={JSON.stringify({ l: logo.alt || "logo" })}>
              {img}
            </a>
          ) : (
            <div key={i}>{img}</div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Gallery */

export type GalleryItem = { image: ImageValue | null; alt: string; action: Partial<ButtonAction> };

export type GalleryProps = Spacing & {
  /** carousel: cards side by side with the next one peeking; slideshow: one at a time with dots; grid: rows of 2-3 images. */
  mode: "carousel" | "slideshow" | "grid";
  items: GalleryItem[];
  /** Card width in percent of the block (carousel). */
  cardWidth: number;
  gap: number;
  radius: number;
  /** Seconds between automatic slides (slideshow); 0 = off. */
  autoplay: number;
  dots: boolean;
  dotColor: string;
  /** Grid only. */
  columns: 2 | 3;
  /** Grid only: "auto" keeps each image's own shape; otherwise tiles are cropped to this ratio. */
  ratio: "auto" | "1/1" | "4/5" | "3/4";
  anchor: string;
};

const GRID_RATIOS = new Set(["1/1", "4/5", "3/4"]);

/** Image grid: no scrolling and no JavaScript; each tile can still link like a gallery item. */
function GalleryGrid(p: GalleryProps, ctx: RenderCtx) {
  const items = p.items ?? [];
  const cols = Number(p.columns) === 3 ? 3 : 2;
  const ratio = GRID_RATIOS.has(p.ratio) ? p.ratio : null;
  const vw = Math.round(100 / cols);
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)}>
      <div
        className={`lpb-galgrid${ratio ? " lpb-galgrid-crop" : ""}`}
        style={{ "--lpb-cols": cols, "--lpb-gal-gap": `${p.gap ?? 12}px`, "--lpb-gal-r": `${p.radius ?? 0}px`, "--lpb-gal-ar": ratio ?? undefined } as CSSProperties}
      >
        {items.length === 0 && ctx.isEditing ? <div className="lpb-img-ph">Tambahkan gambar di panel kanan.</div> : null}
        {items.map((item, i) => {
          const img = <Img image={item.image} alt={item.alt} sizes={`(max-width: 480px) ${vw}vw, ${desk(480 / cols)}`} editing={ctx.isEditing} />;
          const attrs = actionAttrs(item.action, galleryItemLabel(item.alt, i), ctx.defaultWa);
          return attrs.href ? (
            <a key={i} className="lpb-galgrid-item" {...attrs}>
              {img}
            </a>
          ) : (
            <div key={i} className="lpb-galgrid-item">
              {img}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function GalleryBlock(p: GalleryProps, ctx: RenderCtx) {
  if (p.mode === "grid") return GalleryGrid(p, ctx);
  const slideshow = p.mode === "slideshow";
  const items = p.items ?? [];
  const width = slideshow ? 100 : Math.min(100, Math.max(40, Number(p.cardWidth) || 85));
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)}>
      <div
        className={`lpb-gal${slideshow ? " lpb-gal-show" : ""}`}
        data-lpb-gal={slideshow && Number(p.autoplay) > 0 ? String(Math.round(Number(p.autoplay) * 1000)) : "0"}
        style={{ "--lpb-gal-w": `${width}%`, "--lpb-gal-gap": `${p.gap ?? 12}px`, "--lpb-gal-r": `${p.radius ?? 0}px`, "--lpb-dot": p.dotColor || "#111" } as CSSProperties}
      >
        <div className="lpb-gal-track">
          {items.length === 0 && ctx.isEditing ? <div className="lpb-img-ph lpb-gal-item">Tambahkan gambar di panel kanan.</div> : null}
          {items.map((item, i) => {
            const img = <Img image={item.image} alt={item.alt} sizes={`(max-width: 480px) ${width}vw, ${desk(4.8 * width)}`} editing={ctx.isEditing} />;
            const attrs = actionAttrs(item.action, galleryItemLabel(item.alt, i), ctx.defaultWa);
            return attrs.href ? (
              <a key={i} className="lpb-gal-item" {...attrs}>
                {img}
              </a>
            ) : (
              <div key={i} className="lpb-gal-item">
                {img}
              </div>
            );
          })}
        </div>
        {p.dots && items.length > 1 ? (
          <div className="lpb-gal-dots" aria-hidden="true">
            {items.map((_, i) => (
              <span key={i} className={i === 0 ? "is-on" : undefined} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Video */

export type VideoProps = Spacing & {
  source: "youtube" | "mp4";
  youtubeUrl: string;
  mp4Url: string;
  poster: ImageValue | null;
  ratio: "16/9" | "9/16" | "1/1" | "4/5";
  autoplayMuted: boolean;
  anchor: string;
};

export function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtu\.be\/|v=|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export function VideoBlock(p: VideoProps, ctx: RenderCtx) {
  const ratio = p.ratio || "16/9";
  let inner: ReactNode = ctx.isEditing ? <div className="lpb-img-ph">Isi link YouTube atau file MP4.</div> : null;
  if (p.source === "youtube") {
    const id = youtubeId(p.youtubeUrl || "");
    if (id) {
      const params = new URLSearchParams({ rel: "0", playsinline: "1" });
      if (p.autoplayMuted) {
        params.set("autoplay", "1");
        params.set("mute", "1");
      }
      inner = ctx.isEditing ? (
        // Avoid loading players inside the editor canvas.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?${params}`}
          title="Video"
          loading="lazy"
          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      );
    }
  } else if (safeUrl(p.mp4Url)) {
    inner = (
      <video
        src={safeUrl(p.mp4Url)!}
        poster={isImage(p.poster) ? p.poster.src : undefined}
        controls={!p.autoplayMuted}
        autoPlay={p.autoplayMuted && !ctx.isEditing}
        muted={p.autoplayMuted}
        loop={p.autoplayMuted}
        playsInline
        preload="metadata"
      />
    );
  }
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)}>
      <div className="lpb-video" style={{ "--lpb-ar": ratio } as CSSProperties}>
        {inner}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- Countdown */

export type CountdownProps = Spacing & {
  title: string;
  endsAt: string;
  doneText: string;
  numColor: string;
  boxBg: string;
  titleColor: string;
  anchor: string;
};

function remaining(endsAt: string) {
  const end = Date.parse(endsAt);
  const ms = Number.isNaN(end) ? 0 : Math.max(0, end - Date.now());
  const s = Math.floor(ms / 1000);
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60, done: ms === 0 };
}

export function CountdownBlock(p: CountdownProps) {
  const r = remaining(p.endsAt);
  const unit = (n: number, label: string, key: string) => (
    <div className="lpb-cd-unit" style={{ background: p.boxBg || "#0b2540", color: p.numColor || "#fff" }}>
      <span className="lpb-cd-num" data-lpb-cd-unit={key}>
        {String(n).padStart(2, "0")}
      </span>
      <span className="lpb-cd-lbl">{label}</span>
    </div>
  );
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={boxStyle(p)} data-lpb-countdown={p.endsAt || ""} data-lpb-done={p.doneText || ""}>
      {p.title ? (
        <p className="lpb-cd-title" style={{ color: p.titleColor || undefined }}>
          {p.title}
        </p>
      ) : null}
      {r.done && p.endsAt ? (
        <p className="lpb-cd-done">{p.doneText || "Promo sudah berakhir"}</p>
      ) : (
        <div className="lpb-cd">
          {unit(r.d, "Hari", "d")}
          {unit(r.h, "Jam", "h")}
          {unit(r.m, "Menit", "m")}
          {unit(r.s, "Detik", "s")}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- Sticky CTA */

export type StickyCtaProps = ButtonItem & { showAfter: number; barBg: string };

export function StickyCtaBlock(p: StickyCtaProps, ctx: RenderCtx) {
  const inner = (
    <div className="lpb-sticky-inner" style={{ background: p.barBg || undefined }}>
      <ButtonEl b={p} ctx={ctx} />
    </div>
  );
  if (ctx.isEditing) {
    return (
      <div className="lpb-sticky-edit">
        <span className="lpb-sticky-tag">Tombol melayang (muncul setelah scroll {p.showAfter ?? 20}%)</span>
        {inner}
      </div>
    );
  }
  return (
    <div className="lpb-sticky" data-lpb-sticky={String(p.showAfter ?? 20)}>
      {inner}
    </div>
  );
}

/* ---------------------------------------------------------------- Section */

export type SectionProps = Spacing & {
  bgImage: ImageValue | null;
  radius: number;
  anchor: string;
};

export function SectionBlock(p: SectionProps, _ctx: RenderCtx, children: ReactNode) {
  return (
    <section
      className="lpb-block lpb-section"
      id={p.anchor || undefined}
      style={{
        ...boxStyle(p),
        backgroundImage: isImage(p.bgImage) ? `url("${p.bgImage.src}")` : undefined,
        borderRadius: p.radius || undefined,
      }}
    >
      {children}
    </section>
  );
}
