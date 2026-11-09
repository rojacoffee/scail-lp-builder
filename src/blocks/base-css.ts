import { LEAD_FORM_CSS } from "./lead-form";
import { PROOF_CSS } from "./proof";
import { SOCIAL_PROOF_CSS } from "./social-proof";

// Stylesheet shared by the editor canvas and published pages. Published pages
// ship this instead of Tailwind so a landing page stays a few KB of CSS.
export const BASE_CSS = `
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0}
body{-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.lpb-page{min-height:100vh;background:var(--lpb-bg,#fff);background-size:cover;background-position:center top;background-attachment:scroll;color:var(--lpb-fg,#111);font-family:var(--lpb-font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);line-height:1.5}
.lpb-wrap{width:100%;max-width:var(--lpb-w,480px);margin:0 auto;background:var(--lpb-wrap-bg,transparent);min-height:100vh;position:relative;padding-bottom:var(--lpb-pb,0px)}
.lpb-wrap img{max-width:100%}
.lpb-block{position:relative}
.lpb-img{display:block;text-decoration:none;color:inherit}
.lpb-img img{display:block;width:100%;height:auto}
.lpb-img-ph{display:flex;align-items:center;justify-content:center;aspect-ratio:4/3;background:repeating-linear-gradient(45deg,#f1f3f5,#f1f3f5 10px,#e9ecef 10px,#e9ecef 20px);color:#868e96;font:500 13px/1.3 system-ui,sans-serif;text-align:center;padding:16px}
.lpb-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;text-decoration:none;border:0;cursor:pointer;font-weight:700;text-align:center;line-height:1.2;transition:transform .12s ease,filter .12s ease;-webkit-tap-highlight-color:transparent}
.lpb-btn:active{transform:scale(.98)}
.lpb-btn:hover{filter:brightness(1.05)}
.lpb-btn-auto{width:auto;margin-left:auto;margin-right:auto}
.lpb-btn-text{display:flex;flex-direction:column;align-items:center}
.lpb-btn-sub{font-weight:400;font-size:.78em;opacity:.92;margin-top:3px}
.lpb-btn svg,.lpb-btn img.lpb-ico{width:1.25em;height:1.25em;flex:none}
.lpb-btn-sm{padding:10px 14px;font-size:14px}
.lpb-btn-md{padding:14px 18px;font-size:16px}
.lpb-btn-lg{padding:18px 20px;font-size:20px}
@keyframes lpb-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}
.lpb-pulse{animation:lpb-pulse 1.6s ease-in-out infinite}
.lpb-stack{display:flex;flex-direction:column}
.lpb-grid{display:grid;grid-template-columns:repeat(var(--lpb-cols,2),minmax(0,1fr))}
.lpb-card{display:flex;flex-direction:column;align-items:stretch;text-align:center;container-type:inline-size}
.lpb-card-img{display:block;width:100%;height:auto;border-radius:var(--lpb-card-r,0px)}
.lpb-card-badge{position:absolute;top:8px;left:8px;padding:3px 8px;border-radius:999px;font:700 11px/1.3 system-ui,sans-serif}
.lpb-grid-odd-center>.lpb-card:last-child:nth-child(odd){grid-column:1/-1;justify-self:center;width:calc((100% - var(--lpb-gap,16px))/2)}
.lpb-grid-odd-full>.lpb-card:last-child:nth-child(odd){grid-column:1/-1}
.lpb-card-media{position:relative;display:block;text-decoration:none;color:inherit}
.lpb-card-name{font-weight:700;margin:10px 0 2px;font-size:17px;line-height:1.25}
.lpb-card-price{font-weight:700;font-size:clamp(14px,9cqi,18px);display:flex;flex-wrap:wrap;justify-content:center;align-items:baseline;column-gap:6px;line-height:1.3}
.lpb-card-strike,.lpb-card-now{white-space:nowrap}
@container (max-width:220px){.lpb-card-price{flex-direction:column;align-items:center;row-gap:0}}
.lpb-card-strike{text-decoration:line-through;opacity:.55;font-size:clamp(11px,6.5cqi,13px);font-weight:400}
.lpb-name-clamp .lpb-card-name{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--lpb-name-lines,2);line-clamp:var(--lpb-name-lines,2);overflow:hidden}
.lpb-name-s .lpb-card-name{font-size:14px}
.lpb-name-l .lpb-card-name{font-size:20px}
.lpb-price-s .lpb-card-price{font-size:clamp(12px,7.5cqi,15px)}
.lpb-price-s .lpb-card-strike{font-size:clamp(10px,5.5cqi,11px)}
.lpb-price-l .lpb-card-price{font-size:clamp(16px,10.5cqi,22px)}
.lpb-price-l .lpb-card-strike{font-size:clamp(12px,7.5cqi,15px)}
.lpb-card .lpb-btn{margin-top:10px}
.lpb-h{margin:0;line-height:1.2}
.lpb-text{margin:0;white-space:normal}
.lpb-text p{margin:0 0 .6em}
.lpb-text p:last-child{margin-bottom:0}
.lpb-divider{border:0;margin:0}
.lpb-gal-track{display:flex;gap:var(--lpb-gal-gap,12px);overflow-x:auto;scroll-snap-type:x mandatory;scroll-behavior:smooth;-webkit-overflow-scrolling:touch;scrollbar-width:none;overscroll-behavior-x:contain}
.lpb-gal-track::-webkit-scrollbar{display:none}
.lpb-gal-item{flex:0 0 var(--lpb-gal-w,85%);scroll-snap-align:start;display:block;text-decoration:none;color:inherit;border-radius:var(--lpb-gal-r,0);overflow:hidden}
.lpb-gal-item img{display:block;width:100%;height:auto}
.lpb-gal-show .lpb-gal-item{scroll-snap-stop:always}
.lpb-galgrid{display:grid;grid-template-columns:repeat(var(--lpb-cols,2),minmax(0,1fr));gap:var(--lpb-gal-gap,12px);align-items:start}
.lpb-galgrid>.lpb-img-ph{grid-column:1/-1}
.lpb-galgrid-item{display:block;text-decoration:none;color:inherit;border-radius:var(--lpb-gal-r,0);overflow:hidden}
.lpb-galgrid-item img{display:block;width:100%;height:auto}
.lpb-galgrid-crop .lpb-galgrid-item img{aspect-ratio:var(--lpb-gal-ar,1/1);object-fit:cover}
.lpb-gal-dots{display:flex;justify-content:center;gap:8px;margin-top:10px}
.lpb-gal-dots span{width:8px;height:8px;border-radius:50%;background:var(--lpb-dot,#111);opacity:.25;cursor:pointer;transition:opacity .2s,transform .2s}
.lpb-gal-dots span.is-on{opacity:1;transform:scale(1.15)}
.lpb-logos{display:grid;grid-template-columns:repeat(var(--lpb-cols,4),minmax(0,1fr));align-items:center}
.lpb-logos img{display:block;width:100%;height:auto;object-fit:contain}
.lpb-logos-title{text-align:center;font-weight:700;margin:0 0 12px}
.lpb-video{position:relative;width:100%;aspect-ratio:var(--lpb-ar,16/9);background:#000;overflow:hidden}
.lpb-video iframe,.lpb-video video{position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:cover}
.lpb-cd{display:flex;justify-content:center;gap:8px}
.lpb-cd-unit{display:flex;flex-direction:column;align-items:center;min-width:58px;padding:8px 6px;border-radius:8px}
.lpb-cd-num{font-weight:800;font-size:24px;line-height:1;font-variant-numeric:tabular-nums}
.lpb-cd-lbl{font-size:11px;margin-top:4px;opacity:.85}
.lpb-cd-title{text-align:center;font-weight:700;margin:0 0 10px}
.lpb-cd-done{text-align:center;font-weight:700}
.lpb-sticky{position:fixed;left:0;right:0;bottom:0;z-index:50;pointer-events:none}
.lpb-sticky-inner{max-width:var(--lpb-w,480px);margin:0 auto;padding:10px 12px calc(10px + env(safe-area-inset-bottom));pointer-events:auto;transform:translateY(120%);transition:transform .25s ease}
.lpb-sticky.is-visible .lpb-sticky-inner{transform:none}
.lpb-sticky-edit{position:relative;border:2px dashed #30afff;border-radius:10px;padding:8px}
.lpb-sticky-edit .lpb-sticky-inner{transform:none;padding:0}
.lpb-sticky-tag{display:block;font:600 11px/1.4 system-ui,sans-serif;color:#0b2540;background:#e7f5ff;border-radius:6px;padding:2px 8px;margin-bottom:6px;width:max-content}
.lpb-section{position:relative;background-size:cover;background-position:center}
.lpb-badge-powered{display:block;text-align:center;font:12px/1.4 system-ui,sans-serif;opacity:.5;padding:16px 0}
${LEAD_FORM_CSS}${PROOF_CSS}${SOCIAL_PROOF_CSS}`;
