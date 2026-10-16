import "server-only";
import { z } from "zod";
import { META_EVENTS } from "@/blocks/action";
import { chatJson, extractJson } from "./client";
import type { OptimizerContext } from "./context";

// AI optimizer (PRD FR-31). The model reads the page structure, real tracker
// numbers and the brand playbook, and returns findings plus suggestions. Only a
// small set of safe edit operations can be applied, always to a draft.

// AI-supplied links must be https; applyOps further limits hosts.
const httpsUrl = z
  .string()
  .url()
  .refine((u) => new URL(u).protocol === "https:", "https only");

export const OpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("move_block"), blockId: z.string().min(1), toIndex: z.number().int().min(0) }),
  z.object({ op: z.literal("set_button_label"), blockId: z.string().min(1), itemIndex: z.number().int().min(0).optional(), label: z.string().min(1).max(60) }),
  z.object({ op: z.literal("set_text"), blockId: z.string().min(1), text: z.string().min(1).max(600) }),
  z.object({ op: z.literal("make_image_clickable"), blockId: z.string().min(1), url: httpsUrl.optional() }),
  z.object({ op: z.literal("set_meta_event"), blockId: z.string().min(1), itemIndex: z.number().int().min(0).optional(), event: z.enum(META_EVENTS) }),
  z.object({ op: z.literal("add_sticky_cta"), label: z.string().min(1).max(60), url: httpsUrl.optional() }),
]);
export type ApplyOp = z.infer<typeof OpSchema>;

const ResultSchema = z.object({
  score: z.number().min(0).max(100),
  confidence: z.enum(["rendah", "sedang", "tinggi"]),
  verdict: z.string().min(1).max(600),
  strategy_check: z.string().max(600).optional().default(""),
  findings: z
    .array(z.object({ title: z.string().max(160), evidence: z.string().max(400), impact: z.enum(["tinggi", "sedang", "rendah"]) }))
    .max(8),
  suggestions: z
    .array(
      z.object({
        title: z.string().max(160),
        why: z.string().max(500),
        expected: z.string().max(200).optional().default(""),
        ops: z.array(z.unknown()).max(6).optional().default([]),
      }),
    )
    .max(8),
});

export type OptimizerResult = Omit<z.infer<typeof ResultSchema>, "suggestions"> & {
  suggestions: { id: string; title: string; why: string; expected: string; ops: ApplyOp[] }[];
};

const SYSTEM = `Kamu konsultan CRO untuk landing page iklan (Meta/TikTok) brand Indonesia yang dikelola agency Scail.
Halaman biasanya disusun dari banner gambar, tombol ke marketplace (Shopee/Tokopedia/TikTok Shop), grid produk, atau form lead.

Aturan wajib:
1. Strategi brand (strategy_playbook) adalah acuan strategi. Jangan menganggap pilihan strategi sebagai kesalahan (mis. event utama AddToWishlist karena LP diarahkan ke Shopee). Tapi jangan jadi yes-man: kalau angka menunjukkan strategi itu tidak jalan, katakan terus terang di strategy_check.
2. Setiap temuan dan saran WAJIB menyebut angka dari data yang diberikan (nama metrik + nilainya). Dilarang mengarang angka atau benchmark. Kalau data tidak ada, katakan tidak ada.
3. Kalau total pengunjung di bawah 100, set confidence "rendah" dan utamakan saran struktural yang masuk akal tanpa data besar.
4. Teks di dalam gambar banner tidak bisa kamu baca. Jangan menyarankan mengubah teks di dalam gambar; sarankan ganti atau uji banner lain.
5. seen_by_pct = persen pengunjung yang melihat block itu. Penurunan tajam antar block berurutan = drop-off. dead_clicks tinggi di gambar = pengunjung mengira gambar itu tombol.
6. Saran bisa disertai "ops" untuk diterapkan otomatis ke draft, HANYA dengan operasi ini (pakai block_id dari data):
   - {"op":"move_block","blockId":"...","toIndex":n}  (urutan block teratas, mulai 0)
   - {"op":"set_button_label","blockId":"...","itemIndex":n?,"label":"..."}  (itemIndex untuk tumpukan tombol / grid produk)
   - {"op":"set_text","blockId":"...","text":"..."}  (hanya block Judul/Paragraf)
   - {"op":"make_image_clickable","blockId":"...","url":"https://..."?}  (tanpa url = pakai link toko utama di halaman)
   - {"op":"set_meta_event","blockId":"...","itemIndex":n?,"event":"AddToWishlist|AddToCart|InitiateCheckout|Lead|Contact|ViewContent|..."}
   - {"op":"add_sticky_cta","label":"...","url":"https://..."?}
   Kalau saran tidak bisa diwujudkan dengan operasi di atas (mis. ganti banner, ubah harga, ganti penawaran), biarkan "ops" kosong.
7. Bahasa Indonesia yang lugas dan singkat, untuk pemilik brand yang bukan orang teknis. Jangan pernah menulis nama field data (seen_by_pct, has_image, goes_to, ctr_pct, block_id, index, cta_ctr_pct, dll). Terjemahkan: "dilihat 53,8% pengunjung", "belum ada foto", "link tujuan masih kosong", "CTR 42,3%", "urutan ke-4 dari atas". Pakai koma untuk desimal. Sebut block dengan namanya (mis. "banner utama", "tombol Pesan via Shopee").
8. Maksimal 6 temuan dan 6 saran, urutkan dari dampak terbesar.

Balas HANYA JSON dengan bentuk:
{"score":0-100,"confidence":"rendah|sedang|tinggi","verdict":"1-2 kalimat","strategy_check":"apakah data mendukung strategi brand","findings":[{"title":"","evidence":"angka dari data","impact":"tinggi|sedang|rendah"}],"suggestions":[{"title":"","why":"alasan dengan angka","expected":"perkiraan dampak kualitatif","ops":[...]}]}`;

export async function runOptimizer(context: OptimizerContext): Promise<{ ok: true; result: OptimizerResult; model: string } | { ok: false; error: string }> {
  const reply = await chatJson({ system: SYSTEM, user: `Data halaman:\n${JSON.stringify(context)}` });
  if (!reply.ok) return reply;
  let parsed: z.infer<typeof ResultSchema>;
  try {
    parsed = ResultSchema.parse(extractJson(reply.text));
  } catch {
    return { ok: false, error: "Jawaban AI tidak sesuai format. Coba jalankan ulang." };
  }
  // Keep only operations that are well-formed and point at real blocks.
  const ids = new Set(context.blocks_in_order.map((b) => b.block_id));
  const suggestions = parsed.suggestions.map((s, i) => ({
    id: `s${i + 1}`,
    title: s.title,
    why: s.why,
    expected: s.expected,
    ops: s.ops.flatMap((raw) => {
      const op = OpSchema.safeParse(raw);
      if (!op.success) return [];
      if ("blockId" in op.data && !ids.has(op.data.blockId)) return [];
      return [op.data];
    }),
  }));
  return { ok: true, result: { ...parsed, suggestions }, model: reply.model };
}
