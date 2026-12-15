// Splits text into user-perceived characters (Thai vowels and tone marks stay with their consonant).
export function graphemes(s: string): string[] {
  try {
    const seg = new (Intl as any).Segmenter('th', { granularity: 'grapheme' });
    return Array.from(seg.segment(s), (x: any) => x.segment as string);
  } catch {
    return Array.from(s);
  }
}

