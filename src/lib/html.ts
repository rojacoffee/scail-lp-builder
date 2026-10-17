// Minimal React-element → HTML serializer for published pages. Next forbids
// react-dom/server in route handlers, and our block renders are pure functions
// returning host elements, so a small walker is enough. Hooks are not supported.
import { Fragment, isValidElement, type ReactNode } from "react";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

const ATTR_NAMES: Record<string, string> = {
  className: "class",
  htmlFor: "for",
  srcSet: "srcset",
  autoPlay: "autoplay",
  playsInline: "playsinline",
  allowFullScreen: "allowfullscreen",
  crossOrigin: "crossorigin",
  tabIndex: "tabindex",
  readOnly: "readonly",
  maxLength: "maxlength",
  minLength: "minlength",
  autoComplete: "autocomplete",
  inputMode: "inputmode",
  referrerPolicy: "referrerpolicy",
  fetchPriority: "fetchpriority",
};

const SKIP_PROPS = new Set(["children", "dangerouslySetInnerHTML", "key", "ref", "suppressHydrationWarning", "defaultValue", "defaultChecked"]);

const UNITLESS = new Set([
  "animationIterationCount",
  "aspectRatio",
  "flex",
  "flexGrow",
  "flexShrink",
  "fontWeight",
  "lineHeight",
  "opacity",
  "order",
  "orphans",
  "widows",
  "zIndex",
  "zoom",
]);

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function styleToString(style: Record<string, unknown>): string {
  const out: string[] = [];
  for (const [key, raw] of Object.entries(style)) {
    if (raw === undefined || raw === null || raw === "" || raw === false) continue;
    const isCustom = key.startsWith("--");
    const name = isCustom ? key : key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
    const value = typeof raw === "number" && !isCustom && raw !== 0 && !UNITLESS.has(key) ? `${raw}px` : String(raw);
    out.push(`${name}:${value}`);
  }
  return out.join(";");
}

function attrs(props: Record<string, unknown>): string {
  let out = "";
  for (const [key, value] of Object.entries(props)) {
    if (SKIP_PROPS.has(key) || value === undefined || value === null || value === false) continue;
    if (/^on[A-Z]/.test(key) || typeof value === "function") continue;
    const name = ATTR_NAMES[key] ?? key;
    if (key === "style" && typeof value === "object") {
      const css = styleToString(value as Record<string, unknown>);
      if (css) out += ` style="${escapeHtml(css)}"`;
      continue;
    }
    if (value === true) {
      out += ` ${name}`;
      continue;
    }
    out += ` ${name}="${escapeHtml(String(value))}"`;
  }
  return out;
}

export function renderToHtml(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string") return escapeHtml(node);
  if (typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(renderToHtml).join("");
  if (!isValidElement(node)) return "";

  const { type } = node;
  const props = (node.props ?? {}) as Record<string, unknown> & { children?: ReactNode };

  if (type === Fragment) return renderToHtml(props.children);
  if (typeof type === "function") {
    // One broken component (bad saved data) drops out instead of failing the whole page.
    try {
      return renderToHtml((type as (p: unknown) => ReactNode)(props));
    } catch (e) {
      console.error("component render failed", (type as { name?: string }).name, e);
      return "";
    }
  }
  // Tag names come from code, but never emit one that could carry markup.
  if (typeof type !== "string" || !/^[a-z][a-z0-9-]*$/.test(type)) return "";

  const open = `<${type}${attrs(props)}>`;
  if (VOID.has(type)) return open;
  const inner = (props.dangerouslySetInnerHTML as { __html?: string } | undefined)?.__html ?? renderToHtml(props.children);
  return `${open}${inner}</${type}>`;
}
