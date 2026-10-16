import "server-only";

// OpenAI-compatible chat call through 9router. Some providers answer with SSE
// even when stream=false (seen in Velin), so both shapes are accepted.

export async function chatJson(opts: { system: string; user: string; model?: string; timeoutMs?: number }): Promise<{ ok: true; text: string; model: string } | { ok: false; error: string }> {
  const base = process.env.NINEROUTER_BASE_URL;
  const key = process.env.NINEROUTER_API_KEY;
  const model = opts.model || process.env.AI_OPTIMIZER_MODEL || "cx/gpt-6-astra";
  if (!base || !key) return { ok: false, error: "9router belum dikonfigurasi." };
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: opts.user },
        ],
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 180_000),
    });
  } catch (e) {
    return { ok: false, error: `Model tidak merespons (${e instanceof Error ? e.name : "error"}).` };
  }
  const raw = await res.text();
  if (!res.ok) return { ok: false, error: `9router ${res.status}: ${raw.slice(0, 200)}` };

  if (raw.trimStart().startsWith("data:")) {
    let text = "";
    for (const line of raw.split("\n")) {
      const l = line.trim();
      if (!l.startsWith("data:") || l === "data: [DONE]") continue;
      try {
        const chunk = JSON.parse(l.slice(5));
        text += chunk.choices?.[0]?.delta?.content ?? chunk.choices?.[0]?.message?.content ?? "";
      } catch {}
    }
    return text ? { ok: true, text, model } : { ok: false, error: "Respons model kosong." };
  }
  try {
    const json = JSON.parse(raw);
    const text = json.choices?.[0]?.message?.content ?? "";
    return text ? { ok: true, text, model: json.model ?? model } : { ok: false, error: "Respons model kosong." };
  } catch {
    return { ok: false, error: "Respons model tidak bisa dibaca." };
  }
}

/** Pull the first JSON object out of a model reply (tolerates code fences). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no json");
  return JSON.parse(body.slice(start, end + 1));
}
