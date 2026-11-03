// Lead form block (PRD FR-13). Renders a plain HTML form that works without
// JavaScript; public/lpb/runtime.js upgrades it to fetch + pixel Lead event.
// The server validates submissions against the published block definition.
import { Fragment, type CSSProperties } from "react";
import type { RenderCtx } from "./components";

export type LeadFieldType = "text" | "tel" | "email" | "textarea" | "select" | "city";

export type LeadField = {
  key: string;
  label: string;
  type: LeadFieldType;
  required: boolean;
  placeholder: string;
  /** Comma-separated options for type=select. */
  options: string;
};

export type LeadFormProps = {
  id?: string;
  title: string;
  subtitle: string;
  fields: LeadField[];
  submitLabel: string;
  submitBg: string;
  submitColor: string;
  radius: number;
  labelColor: string;
  cardBg: string;
  after: "message" | "redirect" | "whatsapp";
  successMessage: string;
  redirectUrl: string;
  waNumber: string;
  /** WhatsApp text; {nama}, {wa}, or any field key in braces is replaced. */
  waTemplate: string;
  metaEvent: "Lead" | "CompleteRegistration" | "Contact" | "";
  /** "2" = two steps: contact first (saved as a partial lead), the rest after "Lanjut". */
  steps: "1" | "2";
  /** Position (1-based) of the first field in step 2. */
  step2From: number;
  nextLabel: string;
  padY: number;
  padX: number;
  bg: string;
  anchor: string;
};

export const LEAD_FORM_DEFAULTS: Omit<LeadFormProps, "id"> = {
  title: "Daftar sekarang",
  subtitle: "Isi data singkat, tim kami akan menghubungi kamu.",
  fields: [
    { key: "nama", label: "Nama", type: "text", required: true, placeholder: "Nama lengkap", options: "" },
    { key: "wa", label: "Nomor WhatsApp", type: "tel", required: true, placeholder: "08xxxxxxxxxx", options: "" },
  ],
  submitLabel: "Kirim",
  submitBg: "#0b2540",
  submitColor: "#ffffff",
  radius: 10,
  labelColor: "",
  cardBg: "#ffffff",
  after: "message",
  successMessage: "Terima kasih! Data kamu sudah kami terima.",
  redirectUrl: "",
  waNumber: "",
  waTemplate: "Halo, saya {nama}. Saya baru isi form di halaman kamu.",
  metaEvent: "Lead",
  steps: "1",
  step2From: 3,
  nextLabel: "Lanjut",
  padY: 16,
  padX: 16,
  bg: "",
  anchor: "",
};

/** Number of fields in step 1 of a two-step form (all fields for a one-step form). */
export function stepOneCount(form: Pick<LeadFormProps, "fields" | "steps" | "step2From">): number {
  const n = (form.fields ?? []).length;
  if (form.steps !== "2" || n < 2) return n;
  return Math.max(1, Math.min(n - 1, Math.round(Number(form.step2From) || 3) - 1));
}

export function fieldKey(raw: string, index: number): string {
  const k = raw.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
  return k || `field_${index + 1}`;
}

export const LEAD_FORM_CSS = `
.lpb-form-card{padding:18px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.lpb-form-title{margin:0 0 4px;font-size:20px;font-weight:800;line-height:1.25}
.lpb-form-sub{margin:0 0 14px;font-size:14px;opacity:.75}
.lpb-form{display:flex;flex-direction:column;gap:12px}
.lpb-form label{display:flex;flex-direction:column;gap:5px;font-size:14px;font-weight:600}
.lpb-form input,.lpb-form select,.lpb-form textarea{font:inherit;font-weight:400;font-size:16px;padding:11px 12px;border:1px solid #ced4da;border-radius:8px;background:#fff;color:#111;width:100%}
.lpb-form textarea{min-height:90px;resize:vertical}
.lpb-form input:focus,.lpb-form select:focus,.lpb-form textarea:focus{outline:2px solid #30afff;outline-offset:1px;border-color:#30afff}
.lpb-form .lpb-req{color:#e03131;margin-left:2px}
.lpb-hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden}
.lpb-form button[type=submit],.lpb-form .lpb-form-next{font:inherit;font-weight:700;font-size:16px;padding:14px;border:0;cursor:pointer}
.lpb-form button[disabled]{opacity:.6;cursor:wait}
.lpb-form-msg{margin:0;padding:12px;border-radius:8px;font-size:14px}
.lpb-form-msg.is-ok{background:#ebfbee;color:#2b8a3e}
.lpb-form-msg.is-err{background:#fff5f5;color:#c92a2a}
.lpb-form-step-edit{margin:4px 0 0;padding:6px 10px;border-radius:6px;background:#e7f5ff;color:#0b2540;font:600 12px/1.4 system-ui,sans-serif}
.lpb-form-steps{margin:0;font-size:13px;opacity:.7}
.lpb-form [data-lpb-hide]{display:none!important}
.lpb-form-back{background:none!important;border:0;padding:6px!important;font:inherit;font-size:14px!important;font-weight:600;color:inherit!important;text-decoration:underline;cursor:pointer;align-self:center}
`;

export function LeadFormBlock(p: LeadFormProps, ctx: RenderCtx) {
  const fields = (p.fields ?? []).map((f, i) => ({ ...f, key: fieldKey(f.key || f.label, i) }));
  const split = stepOneCount(p);
  const twoStep = split < fields.length;
  const inputStyle: CSSProperties = {};
  return (
    <div className="lpb-block" id={p.anchor || undefined} style={{ padding: `${p.padY ?? 0}px ${p.padX ?? 0}px`, background: p.bg || undefined }}>
      <div className="lpb-form-card" style={{ background: p.cardBg || undefined, borderRadius: p.radius ?? 10 }}>
        {p.title ? <h2 className="lpb-form-title">{p.title}</h2> : null}
        {p.subtitle ? <p className="lpb-form-sub">{p.subtitle}</p> : null}
        <form
          className="lpb-form"
          method="post"
          action="/lpb-lead"
          data-lpb-form={p.metaEvent || ""}
          data-lpb-after={p.after}
          data-lpb-steps={twoStep ? "2" : undefined}
          data-lpb-next={twoStep ? p.nextLabel || "Lanjut" : undefined}
          noValidate={ctx.isEditing}
        >
          <input type="hidden" name="_page" value={ctx.pageId ?? ""} />
          <input type="hidden" name="_block" value={p.id ?? ""} />
          {fields.map((f, i) => {
            const step = twoStep ? (i >= split ? "2" : "1") : undefined;
            const divider = twoStep && ctx.isEditing && i === split ? <p className="lpb-form-step-edit">Langkah 2 (muncul setelah tombol &quot;{p.nextLabel || "Lanjut"}&quot;)</p> : null;
            const label = (
              <span>
                {f.label || f.key}
                {f.required ? <span className="lpb-req">*</span> : null}
              </span>
            );
            if (f.type === "textarea") {
              return (
                <Fragment key={f.key}>{divider}<label data-lpb-step={step} style={{ color: p.labelColor || undefined }}>
                  {label}
                  <textarea name={f.key} required={f.required} placeholder={f.placeholder || undefined} maxLength={1000} style={inputStyle} />
                </label></Fragment>
              );
            }
            if (f.type === "select") {
              const options = (f.options || "").split(",").map((o) => o.trim()).filter(Boolean);
              return (
                <Fragment key={f.key}>{divider}<label data-lpb-step={step} style={{ color: p.labelColor || undefined }}>
                  {label}
                  <select name={f.key} required={f.required}>
                    {/* An enabled empty option stays selected by default and fails `required`. */}
                    <option value="">
                      {f.placeholder || "Pilih…"}
                    </option>
                    {options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </label></Fragment>
              );
            }
            const type = f.type === "tel" ? "tel" : f.type === "email" ? "email" : "text";
            return (
              <Fragment key={f.key}>{divider}<label data-lpb-step={step} style={{ color: p.labelColor || undefined }}>
                {label}
                <input
                  type={type}
                  name={f.key}
                  required={f.required}
                  placeholder={f.placeholder || undefined}
                  inputMode={f.type === "tel" ? "tel" : f.type === "email" ? "email" : undefined}
                  autoComplete={f.type === "tel" ? "tel" : f.type === "email" ? "email" : f.key === "nama" ? "name" : undefined}
                  maxLength={200}
                />
              </label></Fragment>
            );
          })}
          <div className="lpb-hp" aria-hidden="true">
            <label>
              Website
              <input type="text" name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <button type="submit" style={{ background: p.submitBg || "#0b2540", color: p.submitColor || "#fff", borderRadius: p.radius ?? 10 }}>
            {p.submitLabel || "Kirim"}
          </button>
          <p className="lpb-form-msg" role="status" hidden></p>
        </form>
      </div>
    </div>
  );
}

/** Find a LeadForm block by id in published page data (including slots). */
export function findLeadForm(content: unknown, blockId: string): LeadFormProps | null {
  const walk = (blocks: unknown): LeadFormProps | null => {
    if (!Array.isArray(blocks)) return null;
    for (const b of blocks) {
      const block = b as { type?: string; props?: Record<string, unknown> };
      if (block?.type === "LeadForm" && block.props?.id === blockId) return { ...LEAD_FORM_DEFAULTS, ...(block.props as Partial<LeadFormProps>) } as LeadFormProps;
      const nested = walk(block?.props?.content);
      if (nested) return nested;
    }
    return null;
  };
  return walk(content);
}

export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{([a-z0-9_]+)\}/gi, (_, k: string) => values[k.toLowerCase()] ?? "");
}
