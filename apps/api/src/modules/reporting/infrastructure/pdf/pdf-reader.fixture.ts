import { inflateSync } from 'node:zlib';

/** What a PDF made here contains, read back from its bytes (tests only). */
export interface ReadPdf {
  /** The text of each page, one entry per drawn piece. */
  readonly pages: readonly string[][];
  readonly objects: ReadonlyMap<number, string>;
}

const HEX = /<([0-9a-f]+)> <([0-9a-f]+)>/g;

function streamOf(object: string): string {
  const start = object.indexOf('stream\n') + 'stream\n'.length;
  return inflateSync(Buffer.from(object.slice(start, object.lastIndexOf('\nendstream')), 'latin1')).toString('latin1');
}

/** Glyph to character of one font, from its ToUnicode table. */
function charactersOf(cmap: string): Map<string, string> {
  return new Map([...cmap.matchAll(HEX)].map(([, glyph = '', char = '']) => [glyph, Buffer.from(char, 'hex').swap16().toString('utf16le')]));
}

export function readPdf(bytes: Uint8Array): ReadPdf {
  const text = Buffer.from(bytes).toString('latin1');
  const offsets = [...text.slice(Number(/startxref\n(\d+)/.exec(text)?.[1])).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
  const objects = new Map(
    offsets.map((offset, i) => {
      const head = `${i + 1} 0 obj\n`;
      if (!text.startsWith(head, offset)) throw new TypeError(`Object ${i + 1} is not where the cross-reference table says`);
      return [i + 1, text.slice(offset + head.length, text.indexOf('\nendobj', offset))] as const;
    }),
  );
  const all = [...objects.values()];
  const pageObjects = all.filter((o) => o.includes('/Type /Page '));
  const pages = pageObjects.map((page) => {
    const fonts = new Map(
      [...(/\/Font << (.*?) >>/.exec(page)?.[1] ?? '').matchAll(/\/(\w+) (\d+) 0 R/g)].map(([, key = '', id]) => {
        const cmap = /\/ToUnicode (\d+) 0 R/.exec(objects.get(Number(id)) ?? '')?.[1];
        return [key, charactersOf(streamOf(objects.get(Number(cmap)) ?? ''))] as const;
      }),
    );
    const content = streamOf(objects.get(Number(/\/Contents (\d+) 0 R/.exec(page)?.[1])) ?? '');
    return [...content.matchAll(/\/(\w+) [\d.]+ Tf .*? <([0-9a-f]*)> Tj/g)].map(([, key = '', codes = '']) =>
      (codes.match(/.{4}/g) ?? []).map((glyph) => fonts.get(key)?.get(glyph) ?? '�').join(''),
    );
  });
  return { pages, objects };
}
