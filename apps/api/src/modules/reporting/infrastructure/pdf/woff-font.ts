import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** What a PDF needs of a font: the TrueType file to embed, and which glyph (and how wide) each character is. */
export interface EmbeddableFont {
  readonly name: string;
  readonly file: Buffer;
  readonly glyphs: ReadonlyMap<number, number>;
  /** Width of every glyph in thousandths of the font size. */
  readonly widths: readonly number[];
  readonly ascent: number;
  readonly descent: number;
  readonly box: readonly number[];
}

const NEEDED = ['cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp'] as const;
type Tables = ReadonlyMap<string, Buffer>;

/** WOFF 1.0 is a TrueType file with each table zlib-compressed. */
function tablesOf(woff: Buffer): Tables {
  const tables = new Map<string, Buffer>();
  for (let i = 0; i < woff.readUInt16BE(12); i += 1) {
    const entry = 44 + i * 20;
    const start = woff.readUInt32BE(entry + 4);
    const packed = woff.subarray(start, start + woff.readUInt32BE(entry + 8));
    const length = woff.readUInt32BE(entry + 12);
    tables.set(woff.toString('latin1', entry, entry + 4), packed.length < length ? inflateSync(packed) : Buffer.from(packed));
  }
  return tables;
}

function table(tables: Tables, tag: string): Buffer {
  const found = tables.get(tag);
  if (found === undefined) throw new TypeError(`The font has no "${tag}" table`);
  return found;
}

const padded = (data: Buffer): Buffer => Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);

function checksum(data: Buffer): number {
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum = (sum + data.readUInt32BE(i)) >>> 0;
  return sum;
}

/** The TrueType file: the table directory, then the tables. */
function trueType(tables: Tables): Buffer {
  const directory = Buffer.alloc(12 + NEEDED.length * 16);
  directory.writeUInt32BE(0x00010000, 0);
  directory.writeUInt16BE(NEEDED.length, 4);
  const power = Math.floor(Math.log2(NEEDED.length));
  directory.writeUInt16BE(2 ** power * 16, 6);
  directory.writeUInt16BE(power, 8);
  directory.writeUInt16BE((NEEDED.length - 2 ** power) * 16, 10);
  const parts: Buffer[] = [directory];
  let offset = directory.length;
  NEEDED.forEach((tag, i) => {
    const data = table(tables, tag);
    const body = padded(data);
    const at = 12 + i * 16;
    directory.write(tag, at, 'latin1');
    directory.writeUInt32BE(checksum(body), at + 4);
    directory.writeUInt32BE(offset, at + 8);
    directory.writeUInt32BE(data.length, at + 12);
    parts.push(body);
    offset += body.length;
  });
  return Buffer.concat(parts);
}

/** Character codes to glyphs: the format 4 table every web font has. */
function glyphsOf(cmap: Buffer): Map<number, number> {
  const table = cmap.subarray(cmap.readUInt32BE(8));
  if (table.readUInt16BE(0) !== 4) throw new TypeError('The font has no format 4 character table');
  const segments = table.readUInt16BE(6) / 2;
  const at = (part: number, i: number) => 14 + part * segments * 2 + (part > 0 ? 2 : 0) + i * 2;
  const glyphs = new Map<number, number>();
  for (let i = 0; i < segments; i += 1) {
    const [end, start, delta, range] = [table.readUInt16BE(at(0, i)), table.readUInt16BE(at(1, i)), table.readUInt16BE(at(2, i)), table.readUInt16BE(at(3, i))];
    for (let code = start; code <= end && code !== 0xffff; code += 1) {
      const listed = range === 0 ? code : table.readUInt16BE(at(3, i) + range + (code - start) * 2);
      const glyph = listed === 0 ? 0 : (listed + delta) & 0xffff;
      if (glyph !== 0) glyphs.set(code, glyph);
    }
  }
  return glyphs;
}

export function readWoff(path: string, name: string): EmbeddableFont {
  const tables = tablesOf(readFileSync(path));
  const [head, hhea, hmtx] = [table(tables, 'head'), table(tables, 'hhea'), table(tables, 'hmtx')];
  const scaled = (units: number) => Math.round((units * 1000) / head.readUInt16BE(18));
  const measured = hhea.readUInt16BE(34);
  const widths = Array.from({ length: table(tables, 'maxp').readUInt16BE(4) }, (_, glyph) => scaled(hmtx.readUInt16BE(Math.min(glyph, measured - 1) * 4)));
  return {
    name,
    file: trueType(tables),
    glyphs: glyphsOf(table(tables, 'cmap')),
    widths,
    ascent: scaled(hhea.readInt16BE(4)),
    descent: scaled(hhea.readInt16BE(6)),
    box: [36, 38, 40, 42].map((at) => scaled(head.readInt16BE(at))),
  };
}
