import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { escapeHtml } from "@/lib/html";

// GET only shows a button; confirming is a POST, so link scanners and mail
// previews that fetch the URL cannot opt an address in on their own.
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function page(title: string, bodyHtml: string, status = 200) {
  return new Response(
    `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f4f6f8;color:#1f2933}main{max-width:420px;padding:24px;text-align:center}button{font:inherit;font-weight:600;background:#0b2540;color:#fff;border:0;border-radius:8px;padding:12px 18px;cursor:pointer}</style></head><body><main><h1 style="font-size:20px">${escapeHtml(title)}</h1>${bodyHtml}</main></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" } },
  );
}

async function findRecipient(token: string) {
  if (!token || token.length > 100) return null;
  const rec = await prisma.notifyRecipient.findUnique({
    where: { tokenHash: createHash("sha256").update(token).digest("hex") },
    include: { brand: { select: { name: true } } },
  });
  if (!rec) return null;
  if (!rec.confirmedAt && Date.now() - rec.createdAt.getTime() > TOKEN_TTL_MS) return "expired" as const;
  return rec;
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const rec = await findRecipient(token);
  if (!rec) return page("Link tidak berlaku", "<p>Alamat ini mungkin sudah dihapus dari daftar penerima.</p>", 404);
  if (rec === "expired") return page("Link kedaluwarsa", "<p>Minta admin brand menyimpan ulang alamat ini untuk mendapat link baru.</p>", 410);
  if (rec.confirmedAt) return page("Notifikasi sudah aktif", `<p>${escapeHtml(rec.email)} sudah menerima notifikasi lead ${escapeHtml(rec.brand.name)}.</p>`);
  return page(
    "Aktifkan notifikasi lead?",
    `<p>${escapeHtml(rec.email)} akan menerima email setiap ada lead baru untuk ${escapeHtml(rec.brand.name)}.</p><form method="post"><input type="hidden" name="t" value="${escapeHtml(token)}"><button type="submit">Ya, aktifkan</button></form>`,
  );
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const rec = await findRecipient(String(form?.get("t") ?? ""));
  if (!rec) return page("Link tidak berlaku", "<p>Alamat ini mungkin sudah dihapus dari daftar penerima.</p>", 404);
  if (rec === "expired") return page("Link kedaluwarsa", "<p>Minta admin brand menyimpan ulang alamat ini untuk mendapat link baru.</p>", 410);
  if (!rec.confirmedAt) await prisma.notifyRecipient.update({ where: { id: rec.id }, data: { confirmedAt: new Date() } });
  return page("Notifikasi aktif", `<p>${escapeHtml(rec.email)} akan menerima email setiap ada lead baru untuk ${escapeHtml(rec.brand.name)}.</p>`);
}
