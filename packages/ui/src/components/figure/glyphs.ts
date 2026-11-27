export type GlyphKind = 'digit' | 'sep' | 'unit';

export interface Glyph {
  /** Position counted from the end, plus the kind: the least significant digit keeps its identity when the count grows. */
  key: string;
  char: string;
  kind: GlyphKind;
  /** For digits: 0 for the most significant digit (strips start 30 ms apart from it). */
  order: number;
}

const SEPARATORS = new Set(['.', ',', '+', '−', '-', '–', ' ', ' ']);

function kindOf(char: string): GlyphKind {
  if (char >= '0' && char <= '9') return 'digit';
  return SEPARATORS.has(char) ? 'sep' : 'unit';
}

/** Splits formatted text ("1,240", "56.3%", "12 d", "−3") into digit slots and static glyphs. */
export function toGlyphs(text: string): Glyph[] {
  const chars = Array.from(text);
  let order = 0;
  return chars.map((char, i) => {
    const kind = kindOf(char);
    const glyph: Glyph = { key: `${chars.length - i}-${kind}`, char, kind, order };
    if (kind === 'digit') order += 1;
    return glyph;
  });
}
