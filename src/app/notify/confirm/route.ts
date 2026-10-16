import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { escapeHtml } from "@/lib/html";

function page(title: string, body: string, status = 200) {
  return new Response(
    `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f4f6f8;color:#1f2933}main{max-width:420px;padding:24px;text-align:center}</style></head><body><main><h1 style="font-size:20px">${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p></main></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  if (!token || token.length > 100) return page("Link tidak valid", "Link konfirmasi tidak lengkap.", 400);
  const hash = createHash("sha256").update(token).digest("hex");
  const rec = await prisma.notifyRecipient.findUnique({ where: { tokenHash: hash }, include: { brand: { select: { name: true } } } });
  if (!rec) return page("Link tidak berlaku", "Alamat ini mungkin sudah dihapus dari daftar penerima.", 404);
  if (!rec.confirmedAt) await prisma.notifyRecipient.update({ where: { id: rec.id }, data: { confirmedAt: new Date() } });
  return page("Notifikasi aktif", `${rec.email} akan menerima email setiap ada lead baru untuk ${rec.brand.name}.`);
}
