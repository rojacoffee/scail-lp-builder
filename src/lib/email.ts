import "server-only";
import { prisma } from "@/lib/prisma";
import { escapeHtml } from "@/lib/html";

// Transactional email through Resend (sending-only key, domain scail.id).

export async function sendEmail(msg: { to: string[]; subject: string; html: string; text: string; replyTo?: string }): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "RESEND_API_KEY not set" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.LEAD_EMAIL_FROM || "Scail LP Builder <notifikasi@scail.id>",
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch((e: unknown) => ({ ok: false, status: 0, text: async () => String(e) }) as Response);
  if (res.ok) return { ok: true };
  return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 300)}` };
}

const RETRY_DELAYS_MS = [0, 5_000, 30_000];

/** Email a new lead to the brand's notification list. Fire-and-forget; retries 3x in-process. */
export function notifyNewLead(leadId: string): void {
  void (async () => {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: { brand: { include: { tracking: true } }, page: { select: { title: true, slug: true } } },
    });
    const to = lead?.brand.tracking?.leadNotifyEmails ?? [];
    if (!lead || to.length === 0 || lead.status === "SPAM") return;

    const f = lead.fields as { values?: Record<string, string>; labels?: Record<string, string> };
    const a = lead.attribution as Record<string, string>;
    const rows = Object.entries(f.values ?? {}).map(([k, v]) => [f.labels?.[k] ?? k, v] as const);
    const source = [a?.utm_source, a?.utm_campaign].filter(Boolean).join(" · ");
    const appBase = `https://${process.env.APP_HOST || "lp.scail.id"}`;
    const inbox = `${appBase}/app/b/${lead.brand.slug}/leads/${lead.id}`;
    const wa = lead.phone ? `https://wa.me/${lead.phone}` : null;
    const who = lead.name || lead.phone || "Lead baru";

    const html = `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2933">
<div style="max-width:520px;margin:0 auto;padding:24px 16px">
<div style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:20px">
<p style="margin:0 0 4px;font-size:13px;color:#6b7280">${escapeHtml(lead.brand.name)} · ${escapeHtml(lead.page?.title ?? "Form lead")}</p>
<h1 style="margin:0 0 16px;font-size:20px">Lead baru: ${escapeHtml(who)}</h1>
<table style="width:100%;border-collapse:collapse;font-size:14px">
${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:#6b7280;width:40%;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0">${escapeHtml(v)}</td></tr>`).join("")}
${source ? `<tr><td style="padding:6px 0;color:#6b7280">Sumber</td><td style="padding:6px 0">${escapeHtml(source)}</td></tr>` : ""}
</table>
<p style="margin:20px 0 0">
${wa ? `<a href="${escapeHtml(wa)}" style="display:inline-block;background:#25d366;color:#fff;text-decoration:none;font-weight:600;padding:10px 16px;border-radius:8px;margin-right:8px">Chat WhatsApp</a>` : ""}
<a href="${escapeHtml(inbox)}" style="display:inline-block;background:#0b2540;color:#fff;text-decoration:none;font-weight:600;padding:10px 16px;border-radius:8px">Buka di inbox</a>
</p></div>
<p style="font-size:12px;color:#9aa5b1;text-align:center;margin-top:16px">Dikirim oleh Scail LP Builder. Atur penerima di tab Lead.</p>
</div></body></html>`;
    const text = [`Lead baru: ${who}`, `${lead.brand.name} · ${lead.page?.title ?? "Form lead"}`, "", ...rows.map(([k, v]) => `${k}: ${v}`), source ? `Sumber: ${source}` : "", "", wa ? `Chat WA: ${wa}` : "", `Inbox: ${inbox}`]
      .filter((l, i, arr) => l !== "" || arr[i - 1] !== "")
      .join("\n");

    for (const delay of RETRY_DELAYS_MS) {
      if (delay) await new Promise((r) => setTimeout(r, delay));
      const res = await sendEmail({ to, subject: `Lead baru ${lead.brand.name}: ${who}`, html, text, replyTo: lead.email ?? undefined });
      if (res.ok) return;
      console.error("lead email failed", leadId, res.error);
    }
  })().catch((e) => console.error("lead email crashed", leadId, e));
}
