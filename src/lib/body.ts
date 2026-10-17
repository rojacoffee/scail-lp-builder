import "server-only";

/**
 * Read a request body as text, stopping once it exceeds `maxBytes` instead of
 * buffering whatever the client sends.
 */
export async function readBodyLimited(req: Request, maxBytes: number): Promise<{ text: string } | { error: 413 | 400 }> {
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) return { error: 413 };
  if (!req.body) return { text: "" };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { error: 413 };
      }
      chunks.push(value);
    }
  } catch {
    // Client aborted or the connection broke mid-body.
    return { error: 400 };
  }
  return { text: new TextDecoder().decode(Buffer.concat(chunks)) };
}

/** Same as readBodyLimited, returning raw bytes (for multipart uploads). */
export async function readBodyBytesLimited(req: Request, maxBytes: number): Promise<{ bytes: Buffer } | { error: 413 | 400 }> {
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) return { error: 413 };
  if (!req.body) return { bytes: Buffer.alloc(0) };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { error: 413 };
      }
      chunks.push(value);
    }
  } catch {
    return { error: 400 };
  }
  return { bytes: Buffer.concat(chunks) };
}
