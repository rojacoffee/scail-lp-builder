// Invisible order code for WhatsApp messages (PRD-order-wa §4.1, "cara A").
// 8 Crockford base32 chars = 40 bits, written as zero-width characters between
// two word joiners. The same code goes after the first word and at the end of
// the message, so editing either end still leaves one copy. public/lpb/runtime.js
// carries a copy of encode/insert (no imports there); keep them in sync.

export const WA_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const MARK = "⁠";
const ZERO = "​";
const ONE = "‌";
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

export function isWaCode(code: string): boolean {
  return CODE_RE.test(code);
}

export function encodeWaCode(code: string): string {
  if (!isWaCode(code)) throw new Error("bad code");
  let out = MARK;
  for (const ch of code) {
    const v = WA_CODE_ALPHABET.indexOf(ch);
    for (let b = 4; b >= 0; b--) out += (v >> b) & 1 ? ONE : ZERO;
  }
  return out + MARK;
}

/** Every code found in a pasted message (usually the same one twice), in order, without repeats. */
export function decodeWaCodes(text: string): string[] {
  const found: string[] = [];
  const re = new RegExp(`${MARK}([${ZERO}${ONE}]{40})${MARK}`, "g");
  for (const m of text.matchAll(re)) {
    let code = "";
    for (let i = 0; i < 40; i += 5) {
      let v = 0;
      for (let b = 0; b < 5; b++) v = (v << 1) | (m[1][i + b] === ONE ? 1 : 0);
      code += WA_CODE_ALPHABET[v];
    }
    if (!found.includes(code)) found.push(code);
  }
  return found;
}

/** The message with the code after the first word and at the end. */
export function insertWaCode(message: string, code: string): string {
  const enc = encodeWaCode(code);
  const sp = message.indexOf(" ");
  const head = sp > 0 ? message.slice(0, sp) + enc + message.slice(sp) : message;
  return head + enc;
}

/** Text without any of our invisible characters (what the buyer sees). */
export function visibleText(text: string): string {
  return text.replace(/[⁠​‌]/g, "");
}
