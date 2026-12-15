// Text width without a browser: a per-character estimate for IBM Plex Sans Thai / JetBrains Mono.
// Same numbers everywhere (Node tests, Remotion render, the player), so layouts never shift.
import { graphemes } from '../scene/graphemes';

const THAI_COMBINING = /[ัิ-ฺ็-๎]/g;

function charW(ch: string): number {
  const c = ch.replace(THAI_COMBINING, '');
  if (!c) return 0;
  const k = c.codePointAt(0)!;
  if (k >= 0x0e00 && k <= 0x0e7f) return 0.6;
  if (c === ' ') return 0.27;
  if ('il.,:;|!\'`'.includes(c)) return 0.26;
  if ('fjrt()[]{}'.includes(c)) return 0.36;
  if ('mwMW@%'.includes(c)) return 0.85;
  if (/[A-Z]/.test(c)) return 0.64;
  if (/[0-9]/.test(c)) return 0.56;
  if (/[a-z]/.test(c)) return 0.52;
  if (k > 0x2e80) return 1; // CJK, emoji
  return 0.56;
}

/** Width in px of `text` at `size` px. `mono` for code. */
export function measure(text: string, size: number, weight = 500, mono = false): number {
  const g = graphemes(String(text ?? ''));
  if (mono) return g.length * size * 0.6;
  const bold = weight >= 600 ? 1.05 : 1;
  return g.reduce((a, ch) => a + charW(ch), 0) * size * bold;
}

/** Breaks text into lines no wider than maxW (by words; long words and Thai runs break by grapheme). */
export function wrap(text: string, maxW: number, size: number, weight = 500, maxLines = 3): string[] {
  const out: string[] = [];
  for (const para of String(text ?? '').split('\n')) {
    const words = para.split(/(\s+)/).filter((w) => w !== '');
    let line = '';
    const push = () => { if (line.trim()) out.push(line.trim()); line = ''; };
    for (const w of words) {
      if (measure(line + w, size, weight) <= maxW) { line += w; continue; }
      if (line.trim() && measure(w, size, weight) <= maxW) { push(); line = w.trimStart(); continue; }
      // break inside the word
      for (const ch of graphemes(w)) {
        if (measure(line + ch, size, weight) > maxW && line.trim()) push();
        line += ch;
      }
    }
    push();
  }
  if (out.length > maxLines) {
    const kept = out.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/.{0,1}$/u, '…');
    return kept;
  }
  return out.length ? out : [''];
}
