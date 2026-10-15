// Pixel ID validation, base-code snippets for published pages, and the custom
// code scanner that keeps Meta/TikTok base code out of custom code (PRD §4.4b).

export const META_PIXEL_RE = /^\d{8,20}$/;
export const TIKTOK_PIXEL_RE = /^[A-Z0-9]{10,30}$/;
export const GA4_RE = /^G-[A-Z0-9]{4,20}$/;
export const CLARITY_RE = /^[a-z0-9]{6,20}$/;

export function cleanIdList(raw: string[], re: RegExp, upper = false): string[] {
  const out = new Set<string>();
  for (const v of raw) {
    const id = upper ? v.trim().toUpperCase() : v.trim();
    if (id && re.test(id)) out.add(id);
  }
  return [...out];
}

export type PixelSet = {
  meta: string[];
  tiktok: string[];
  ga4: string | null;
  clarity: string | null;
};

/** Head snippets for the configured pixels. IDs are validated, so string interpolation is safe. */
export function pixelHeadHtml(p: PixelSet): string {
  const parts: string[] = [];
  const meta = p.meta.filter((id) => META_PIXEL_RE.test(id));
  if (meta.length) {
    parts.push(
      `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');` +
        meta.map((id) => `fbq('init','${id}');`).join("") +
        `fbq('track','PageView');</script>`,
    );
  }
  const tiktok = p.tiktok.filter((id) => TIKTOK_PIXEL_RE.test(id));
  if (tiktok.length) {
    parts.push(
      `<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=d.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=d.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};` +
        tiktok.map((id) => `ttq.load('${id}');`).join("") +
        `ttq.page();}(window,document,'ttq');</script>`,
    );
  }
  if (p.ga4 && GA4_RE.test(p.ga4)) {
    parts.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${p.ga4}"></script>` +
        `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${p.ga4}');</script>`,
    );
  }
  if (p.clarity && CLARITY_RE.test(p.clarity)) {
    parts.push(
      `<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${p.clarity}");</script>`,
    );
  }
  return parts.join("\n");
}

export type ScanResult = {
  /** Meta Pixel IDs found in fbq('init', …) calls. */
  metaIds: string[];
  /** TikTok Pixel IDs found in ttq.load(…) calls. */
  tiktokIds: string[];
  ga4Ids: string[];
  /** True when the snippet contains Meta or TikTok base code and must not be saved as custom code. */
  blocked: boolean;
};

export function scanCustomCode(html: string): ScanResult {
  const metaIds = [...html.matchAll(/fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/g)].map((m) => m[1]);
  const tiktokIds = [...html.matchAll(/ttq\.load\(\s*['"]([A-Z0-9]{10,30})['"]/gi)].map((m) => m[1].toUpperCase());
  const ga4Ids = [...html.matchAll(/gtag\(\s*['"]config['"]\s*,\s*['"](G-[A-Z0-9]{4,20})['"]/gi)].map((m) => m[1].toUpperCase());
  const hasMetaBase = /connect\.facebook\.net\/[^"']*fbevents\.js/.test(html) || metaIds.length > 0;
  const hasTiktokBase = /analytics\.tiktok\.com\/i18n\/pixel/.test(html) || tiktokIds.length > 0;
  return {
    metaIds: [...new Set(metaIds)],
    tiktokIds: [...new Set(tiktokIds)],
    ga4Ids: [...new Set(ga4Ids)],
    blocked: hasMetaBase || hasTiktokBase,
  };
}
