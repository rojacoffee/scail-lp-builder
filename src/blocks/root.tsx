// Page-level ("root") settings shared by the editor and the published renderer.
import type { CSSProperties, ReactNode } from "react";
import { BASE_CSS } from "./base-css";
import { isImage, type ImageValue } from "./media";

export const FONTS: Record<string, { label: string; stack: string; google?: string }> = {
  system: { label: "Bawaan perangkat", stack: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif' },
  inter: { label: "Inter", stack: '"Inter",system-ui,sans-serif', google: "Inter:wght@400;500;700;800" },
  poppins: { label: "Poppins", stack: '"Poppins",system-ui,sans-serif', google: "Poppins:wght@400;500;700;800" },
  jakarta: { label: "Plus Jakarta Sans", stack: '"Plus Jakarta Sans",system-ui,sans-serif', google: "Plus+Jakarta+Sans:wght@400;500;700;800" },
  montserrat: { label: "Montserrat", stack: '"Montserrat",system-ui,sans-serif', google: "Montserrat:wght@400;500;700;800" },
  dmsans: { label: "DM Sans", stack: '"DM Sans",system-ui,sans-serif', google: "DM+Sans:wght@400;500;700;800" },
  playfair: { label: "Playfair Display (serif)", stack: '"Playfair Display",Georgia,serif', google: "Playfair+Display:wght@400;600;700;800" },
};

export function googleFontHref(font: string): string | null {
  const g = FONTS[font]?.google;
  return g ? `https://fonts.googleapis.com/css2?family=${g}&display=swap` : null;
}

export type RootProps = {
  title: string;
  description: string;
  ogImage: ImageValue | null;
  favicon: ImageValue | null;
  font: string;
  textColor: string;
  pageBg: string;
  pageBgImage: ImageValue | null;
  wrapBg: string;
  maxWidth: "480" | "640" | "960";
};

export const DEFAULT_ROOT: RootProps = {
  title: "",
  description: "",
  ogImage: null,
  favicon: null,
  font: "system",
  textColor: "#111111",
  pageBg: "#ffffff",
  pageBgImage: null,
  wrapBg: "",
  maxWidth: "480",
};

export function rootStyle(p: Partial<RootProps>, hasSticky = false): CSSProperties {
  const r = { ...DEFAULT_ROOT, ...p };
  return {
    "--lpb-bg": r.pageBg || "#fff",
    "--lpb-fg": r.textColor || "#111",
    "--lpb-font": FONTS[r.font]?.stack ?? FONTS.system.stack,
    "--lpb-w": `${r.maxWidth || "480"}px`,
    "--lpb-wrap-bg": r.wrapBg || "transparent",
    "--lpb-pb": hasSticky ? "84px" : "0px",
    backgroundImage: isImage(r.pageBgImage) ? `url("${r.pageBgImage.src}")` : undefined,
  } as CSSProperties;
}

/** Wrapper used by the Puck root render (editor). Published pages build the same markup in render.tsx. */
export function RootFrame({ props, children }: { props: Partial<RootProps>; children: ReactNode }) {
  const font = googleFontHref(props.font ?? "system");
  return (
    <div className="lpb-page" style={rootStyle(props)}>
      <style dangerouslySetInnerHTML={{ __html: BASE_CSS }} />
      {font ? <link rel="stylesheet" href={font} /> : null}
      <div className="lpb-wrap">{children}</div>
    </div>
  );
}
