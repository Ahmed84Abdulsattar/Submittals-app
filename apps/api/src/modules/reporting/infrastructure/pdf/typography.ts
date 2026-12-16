import { createRequire } from 'node:module';
import type { PdfFile } from './pdf-file';
import { readWoff, type EmbeddableFont } from './woff-font';

export type Weight = 'regular' | 'semibold';

/** Characters Poppins does not have, written another way. */
const PLAIN: Readonly<Record<string, string>> = { '\t': '    ', '≤': '<=', '≥': '>=', '→': '->', '−': '–', '\u00a0': ' ', '\u200b': '', '\ufeff': '' };

/** Poppins (docs/branding) comes in two files per weight: Latin, and the further European letters. */
const FILES = {
  regular: [['R', 'latin-400'], ['RX', 'latin-ext-400']],
  semibold: [['S', 'latin-600'], ['SX', 'latin-ext-600']],
} as const;

interface LoadedFont {
  readonly key: string;
  readonly font: EmbeddableFont;
}

interface Run {
  readonly key: string;
  readonly glyphs: readonly number[];
  /** Width in thousandths of the font size. */
  readonly units: number;
}

let loaded: Readonly<Record<Weight, readonly LoadedFont[]>> | null = null;

/** Read once per process, from the installed package (no internet at runtime). */
function fonts(): Readonly<Record<Weight, readonly LoadedFont[]>> {
  if (loaded !== null) return loaded;
  const { resolve } = createRequire(import.meta.url);
  const load = (weight: Weight) =>
    FILES[weight].map(([key, file]) => ({ key, font: readWoff(resolve(`@fontsource/poppins/files/poppins-${file}-normal.woff`), `Poppins-${file}`) }));
  loaded = { regular: load('regular'), semibold: load('semibold') };
  return loaded;
}

/** Measures text, turns it into glyphs and embeds the fonts that were used. */
export class Typography {
  /** Characters used per font, so the text of the PDF can be searched and copied. */
  private readonly used = new Map<string, { font: EmbeddableFont; characters: Map<number, string> }>();

  private glyphOf(char: string, weight: Weight): { key: string; font: EmbeddableFont; glyph: number; char: string } | null {
    const code = char.codePointAt(0) ?? 0;
    for (const { key, font } of fonts()[weight]) {
      const glyph = font.glyphs.get(code);
      if (glyph !== undefined) return { key, font, glyph, char };
    }
    return null;
  }

  /** The glyphs of a text: a letter the font lacks keeps its base letter, anything else becomes "?". */
  private glyphsOf(text: string, weight: Weight) {
    const plain = [...text.normalize('NFC')].map((char) => PLAIN[char] ?? char).join('');
    return [...plain].flatMap((char) => {
      const found = this.glyphOf(char, weight) ?? this.glyphOf(char.normalize('NFD').charAt(0), weight) ?? this.glyphOf('?', weight);
      return found === null ? [] : [found];
    });
  }

  width(text: string, size: number, weight: Weight = 'regular'): number {
    const units = this.glyphsOf(text, weight).reduce((sum, { font, glyph }) => sum + (font.widths[glyph] ?? 0), 0);
    return (units * size) / 1000;
  }

  /** The text in pieces of one font each. */
  runs(text: string, weight: Weight): Run[] {
    const runs: { key: string; glyphs: number[]; units: number }[] = [];
    for (const { key, font, glyph, char } of this.glyphsOf(text, weight)) {
      const entry = this.used.get(key) ?? { font, characters: new Map<number, string>() };
      entry.characters.set(glyph, char);
      this.used.set(key, entry);
      const units = font.widths[glyph] ?? 0;
      const last = runs.at(-1);
      if (last?.key === key) {
        last.glyphs.push(glyph);
        last.units += units;
      } else runs.push({ key, glyphs: [glyph], units });
    }
    return runs;
  }

  /** Lines no wider than `width`: one paragraph per typed line, broken between words (a longer word is split). */
  wrap(text: string, width: number, size: number, weight: Weight = 'regular'): string[] {
    const fits = (line: string) => this.width(line, size, weight) <= width;
    return text.split(/\r?\n/).flatMap((paragraph) => {
      const lines: string[] = [];
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        const longer = line === '' ? word : `${line} ${word}`;
        if (fits(longer)) line = longer;
        else {
          if (line !== '') lines.push(line);
          line = '';
          for (const char of word) {
            if (fits(line + char)) line += char;
            else {
              lines.push(line);
              line = char;
            }
          }
        }
      }
      return [...lines, line];
    });
  }

  /** One line, cut with "…" when it is too long. */
  fit(text: string, width: number, size: number, weight: Weight = 'regular'): string {
    if (this.width(text, size, weight) <= width) return text;
    let short = text;
    while (short !== '' && this.width(`${short}…`, size, weight) > width) short = short.slice(0, -1);
    return `${short.trimEnd()}…`;
  }

  /** Writes the used fonts; the resource dictionary of every page. */
  embed(file: PdfFile): string {
    const entries = [...this.used].map(([key, { font, characters }]) => `/${key} ${embedFont(file, font, characters)} 0 R`);
    return `<< ${entries.join(' ')} >>`;
  }
}

const hex = (value: number): string => value.toString(16).padStart(4, '0');

/** What each glyph says, for searching and copying. At most 100 per block (PDF 9.10.3). */
function toUnicode(characters: ReadonlyMap<number, string>): Buffer {
  const pairs = [...characters].map(([glyph, char]) => `<${hex(glyph)}> <${Buffer.from(char, 'utf16le').swap16().toString('hex')}>`);
  const blocks = Array.from({ length: Math.ceil(pairs.length / 100) }, (_, i) => pairs.slice(i * 100, (i + 1) * 100));
  return Buffer.from(
    [
      '/CIDInit /ProcSet findresource begin 12 dict begin begincmap',
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
      '/CMapName /Adobe-Identity-UCS def /CMapType 2 def',
      '1 begincodespacerange <0000> <ffff> endcodespacerange',
      ...blocks.map((block) => `${block.length} beginbfchar\n${block.join('\n')}\nendbfchar`),
      'endcmap CMapName currentdict /CMap defineresource pop end end',
    ].join('\n'),
    'latin1',
  );
}

function embedFont(file: PdfFile, font: EmbeddableFont, characters: ReadonlyMap<number, string>): number {
  const program = file.stream(font.file, `/Length1 ${font.file.length} `);
  const descriptor = file.add(
    `<< /Type /FontDescriptor /FontName /${font.name} /Flags 32 /FontBBox [${font.box.join(' ')}] /ItalicAngle 0 /Ascent ${font.ascent} /Descent ${font.descent} /CapHeight 700 /StemV 80 /FontFile2 ${program} 0 R >>`,
  );
  const descendant = file.add(
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /CIDToGIDMap /Identity /W [0 [${font.widths.join(' ')}]] >>`,
  );
  return file.add(
    `<< /Type /Font /Subtype /Type0 /BaseFont /${font.name} /Encoding /Identity-H /DescendantFonts [${descendant} 0 R] /ToUnicode ${file.stream(toUnicode(characters))} 0 R >>`,
  );
}
