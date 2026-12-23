import { once } from 'node:events';
import { createDeflateRaw, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ImportLimitError } from './limits';
import { readWorkbook } from './sheet-reader';
import { UNIFIED_SD_V1 } from './unified/profiles';
import { buildUnifiedWorkbook } from './unified/write-workbook';
import { writePlainWorkbook, writeWorkbook } from './write-sheets';
import { assertInflatedLimits } from './zip-scan';

const KB = 1024;
const MB = 1024 * KB;

interface Part {
  readonly name: string;
  /** The bytes stored in the archive (already deflated when `method` is 8). */
  readonly stored: Uint8Array;
  readonly method: 0 | 8;
  /** The uncompressed size the central directory declares. */
  readonly size: number;
  /** Local header sizes; default: the central ones. */
  readonly local?: { readonly packed: number; readonly size: number };
  readonly flags?: number;
  readonly centralExtra?: Uint8Array;
  /** Point this entry at the local header of the entry with this index instead of its own. */
  readonly sharesLocalOf?: number;
}

function localHeader(part: Part, name: Uint8Array): Uint8Array {
  const out = new Uint8Array(30 + name.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, part.flags ?? 0, true);
  view.setUint16(8, part.method, true);
  view.setUint32(18, part.local?.packed ?? part.stored.length, true);
  view.setUint32(22, part.local?.size ?? part.size, true);
  view.setUint16(26, name.length, true);
  out.set(name, 30);
  return out;
}

function centralHeader(part: Part, name: Uint8Array, offset: number): Uint8Array {
  const extra = part.centralExtra ?? new Uint8Array(0);
  const out = new Uint8Array(46 + name.length + extra.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x02014b50, true);
  view.setUint16(8, part.flags ?? 0, true);
  view.setUint16(10, part.method, true);
  view.setUint32(20, part.stored.length, true);
  view.setUint32(24, part.size, true);
  view.setUint16(28, name.length, true);
  view.setUint16(30, extra.length, true);
  view.setUint32(42, offset, true);
  out.set(name, 46);
  out.set(extra, 46 + name.length);
  return out;
}

/** A zip archive written by hand, so its headers can say what a hostile file says. */
function zip(parts: readonly Part[], diskCount = parts.length): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let at = 0;
  for (const part of parts) {
    const header = localHeader(part, new TextEncoder().encode(part.name));
    offsets.push(at);
    chunks.push(header, part.stored);
    at += header.length + part.stored.length;
  }
  const directoryStart = at;
  parts.forEach((part, i) => {
    const central = centralHeader(part, new TextEncoder().encode(part.name), offsets[part.sharesLocalOf ?? i] ?? 0);
    chunks.push(central);
    at += central.length;
  });
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, diskCount, true);
  view.setUint16(10, parts.length, true);
  view.setUint32(12, at - directoryStart, true);
  view.setUint32(16, directoryStart, true);
  chunks.push(end);
  return new Uint8Array(Buffer.concat(chunks));
}

/** A deflate stream of `total` zero bytes, built in 1 MB steps so the test never holds the expanded data. */
async function deflatedZeros(total: number): Promise<Uint8Array> {
  const deflate = createDeflateRaw({ level: 9 });
  const out: Buffer[] = [];
  deflate.on('data', (chunk: Buffer) => out.push(chunk));
  const block = Buffer.alloc(MB);
  for (let written = 0; written < total; written += MB) {
    if (!deflate.write(block)) await once(deflate, 'drain');
  }
  deflate.end();
  await once(deflate, 'end');
  return new Uint8Array(Buffer.concat(out));
}

const deflated = (text: string): Part => {
  const raw = new TextEncoder().encode(text);
  return { name: 'xl/workbook.xml', stored: new Uint8Array(deflateRawSync(raw)), method: 8, size: raw.length };
};

const codeOf = (run: () => unknown): string | null => {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof ImportLimitError ? error.code : 'OTHER';
  }
};

describe('the real inflated size of every part is checked before the workbook is parsed', () => {
  it('a part that declares 1 KB but expands to 300 MB is refused at 1 KB, memory stays flat', async () => {
    const bomb = zip([{ name: 'xl/worksheets/sheet1.xml', stored: await deflatedZeros(300 * MB), method: 8, size: KB }]);
    const before = process.memoryUsage().rss;
    expect(codeOf(() => readWorkbook(bomb, []))).toBe('ARCHIVE_LIMITS_EXCEEDED');
    expect(process.memoryUsage().rss - before).toBeLessThan(64 * MB);
  });

  it('a part with a data descriptor (local sizes zero) is bounded by its central size', async () => {
    const stored = await deflatedZeros(8 * MB);
    const part: Part = { name: 'xl/styles.xml', stored, method: 8, size: KB, flags: 0x0008, local: { packed: 0, size: 0 } };
    expect(codeOf(() => readWorkbook(zip([part]), []))).toBe('ARCHIVE_LIMITS_EXCEEDED');
  });

  it('a part that expands to less than declared is not a valid workbook', () => {
    const part = deflated('<workbook/>');
    expect(codeOf(() => assertInflatedLimits(zip([{ ...part, size: part.size + 10 }])))).toBe('NOT_XLSX');
  });

  it('local header sizes that differ from the central directory are refused', () => {
    const part = deflated('<workbook/>');
    expect(codeOf(() => assertInflatedLimits(zip([{ ...part, local: { packed: part.stored.length, size: 50 * MB } }])))).toBe('NOT_XLSX');
  });

  it('zip64 size records are refused', () => {
    const extra = new Uint8Array([0x01, 0x00, 0x08, 0x00, 0, 0, 0, 0, 1, 0, 0, 0]);
    expect(codeOf(() => assertInflatedLimits(zip([{ ...deflated('<workbook/>'), centralExtra: extra }])))).toBe('ARCHIVE_LIMITS_EXCEEDED');
  });

  it('two entries that share one local header are refused', () => {
    const part = deflated('<workbook/>');
    expect(codeOf(() => assertInflatedLimits(zip([part, { ...part, name: 'xl/other.xml', sharesLocalOf: 0 }])))).toBe('NOT_XLSX');
  });

  it('bytes with no end record at all are not a workbook', () => {
    expect(codeOf(() => assertInflatedLimits(new TextEncoder().encode('just some text, not a zip archive')))).toBe('NOT_XLSX');
  });

  it('a damaged compressed part is not a workbook (refused as unreadable, not as too big)', () => {
    const broken = new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
    expect(codeOf(() => assertInflatedLimits(zip([{ name: 'xl/workbook.xml', stored: broken, method: 8, size: 20 }])))).toBe('NOT_XLSX');
  });

  it('an end record whose entry count of this disk differs from the total is refused', () => {
    expect(codeOf(() => assertInflatedLimits(zip([deflated('<workbook/>')], 150)))).toBe('NOT_XLSX');
  });

  it('honest archives pass: a stored and a deflated part, and the workbooks this package writes', async () => {
    const raw = new TextEncoder().encode('<x/>');
    expect(codeOf(() => assertInflatedLimits(zip([deflated('<workbook/>'), { name: 'a.xml', stored: raw, method: 0, size: raw.length }])))).toBeNull();
    const header = { name: 'T', code: 'T1', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 7 };
    expect(codeOf(() => assertInflatedLimits(buildUnifiedWorkbook({ profile: UNIFIED_SD_V1, rows: [], header })))).toBeNull();
    expect(codeOf(() => readWorkbook(writePlainWorkbook([{ name: 'S', header: ['a'], rows: [['x']] }]), ['S']))).toBeNull();
    const styled = await writeWorkbook([{ name: 'S', title: 'T', meta: [], header: ['a'], columns: [{ kind: 'longText' }], rows: [['x']] }]);
    expect(codeOf(() => readWorkbook(styled, ['S']))).toBeNull();
  });
});
