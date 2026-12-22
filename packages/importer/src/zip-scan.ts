import { inflateRawSync } from 'node:zlib';
import { ImportLimitError } from './limits';
import { isVbaPart, macroWorkbook } from './macros';

/** Limits on what the archive declares, checked before anything is inflated (zip bomb). */
export const MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 200;
export const MAX_COMPRESSION_RATIO = 100;
/** Entries below this size are not ratio-checked (tiny parts compress oddly). */
const RATIO_MIN_BYTES = 1024 * 1024;

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const EOCD_MIN = 22;
const MAX_COMMENT = 0xffff;
const CENTRAL_HEADER = 46;

const tooBig = (message: string): ImportLimitError => new ImportLimitError('ARCHIVE_LIMITS_EXCEEDED', message);
const unreadable = (): ImportLimitError => new ImportLimitError('NOT_XLSX', 'The file could not be read as an .xlsx workbook');

function findEndRecord(view: DataView): number {
  const lowest = Math.max(0, view.byteLength - EOCD_MIN - MAX_COMMENT);
  for (let at = view.byteLength - EOCD_MIN; at >= lowest; at--) {
    if (view.getUint32(at, true) === EOCD_SIGNATURE) return at;
  }
  throw unreadable();
}

/** The part name of the central directory entry at `at` (empty when it runs past the end of the file). */
function entryName(bytes: Uint8Array, view: DataView, at: number): string {
  const start = at + CENTRAL_HEADER;
  const end = start + view.getUint16(at + 28, true);
  return end > bytes.length ? '' : new TextDecoder().decode(bytes.subarray(start, end));
}

/**
 * Reads the zip central directory and throws ImportLimitError when the declared sizes, entry count or ratio are too big,
 * or when the archive holds a VBA project (a macro-enabled workbook, NOT_XLSX: risk R11, penetration test F3).
 */
export function assertArchiveLimits(bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEndRecord(view);
  const entries = view.getUint16(end + 10, true);
  const directoryOffset = view.getUint32(end + 16, true);
  if (entries === 0xffff || directoryOffset === 0xffffffff) throw tooBig('The archive uses zip64, which is not accepted');
  if (entries > MAX_ZIP_ENTRIES) throw tooBig(`The archive has more than ${MAX_ZIP_ENTRIES} parts`);
  let at = directoryOffset;
  let compressed = 0;
  let uncompressed = 0;
  for (let i = 0; i < entries; i++) {
    if (at + CENTRAL_HEADER > view.byteLength || view.getUint32(at, true) !== CENTRAL_SIGNATURE) throw unreadable();
    if (isVbaPart(entryName(bytes, view, at))) throw macroWorkbook();
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    if (size >= RATIO_MIN_BYTES && size > packed * MAX_COMPRESSION_RATIO) throw tooBig('A part of the archive is compressed beyond the accepted ratio');
    compressed += packed;
    uncompressed += size;
    if (uncompressed > MAX_UNCOMPRESSED_BYTES) throw tooBig(`The archive expands to more than ${MAX_UNCOMPRESSED_BYTES / (1024 * 1024)} MB`);
    at += CENTRAL_HEADER + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  if (uncompressed >= RATIO_MIN_BYTES && uncompressed > compressed * MAX_COMPRESSION_RATIO) throw tooBig('The archive is compressed beyond the accepted ratio');
}

const LOCAL_SIGNATURE = 0x04034b50;
const LOCAL_HEADER = 30;
const ZIP64_EXTRA = 0x0001;
const DATA_DESCRIPTOR_FLAG = 0x0008;
const DEFLATED = 8;

interface CentralEntry {
  readonly packed: number;
  readonly size: number;
  readonly localOffset: number;
  readonly extra: Uint8Array;
}

/** The end record the workbook reader (SheetJS) uses: the last signature in the file, searched from its very end. */
function readerEndRecord(view: DataView): number {
  for (let at = view.byteLength - 4; at >= 0; at--) {
    if (view.getUint32(at, true) !== EOCD_SIGNATURE) continue;
    if (at > view.byteLength - EOCD_MIN) throw unreadable();
    return at;
  }
  throw unreadable();
}

/** True when an extra field block holds a zip64 record (its sizes would override the 32-bit ones). */
function hasZip64Extra(extra: Uint8Array): boolean {
  const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
  for (let at = 0; at + 4 <= extra.byteLength; at += 4 + view.getUint16(at + 2, true)) {
    if (view.getUint16(at, true) === ZIP64_EXTRA) return true;
  }
  return false;
}

/** The central directory as the workbook reader walks it; the entry count of this disk must equal the total count. */
function centralEntries(bytes: Uint8Array, view: DataView): CentralEntry[] {
  const end = readerEndRecord(view);
  const count = view.getUint16(end + 10, true);
  if (view.getUint16(end + 8, true) !== count) throw unreadable();
  if (count > MAX_ZIP_ENTRIES) throw tooBig(`The archive has more than ${MAX_ZIP_ENTRIES} parts`);
  const entries: CentralEntry[] = [];
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (at + CENTRAL_HEADER > view.byteLength || view.getUint32(at, true) !== CENTRAL_SIGNATURE) throw unreadable();
    const extraStart = at + CENTRAL_HEADER + view.getUint16(at + 28, true);
    const extraEnd = extraStart + view.getUint16(at + 30, true);
    entries.push({
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      localOffset: view.getUint32(at + 42, true),
      extra: bytes.subarray(extraStart, extraEnd),
    });
    at = extraEnd + view.getUint16(at + 32, true);
  }
  return entries;
}

/** Inflates one part, never past its declared size, and returns its real size. */
function inflatedSize(stream: Uint8Array, declared: number): number {
  try {
    return inflateRawSync(stream, { maxOutputLength: Math.max(1, declared) }).length;
  } catch (error) {
    const code = error instanceof Error ? (error as Error & { readonly code?: unknown }).code : undefined;
    if (code === 'ERR_BUFFER_TOO_LARGE') throw tooBig('A part of the archive expands beyond its declared size');
    throw unreadable();
  }
}

/**
 * Checks one part as the workbook reader will read it: from its local header. The local sizes must equal the central ones
 * (or be zero when a data descriptor follows), no zip64 sizes, and a deflated part must really expand to its declared size.
 * Returns the real size.
 */
function assertEntry(bytes: Uint8Array, view: DataView, entry: CentralEntry): number {
  const at = entry.localOffset;
  if (at + LOCAL_HEADER > view.byteLength || view.getUint32(at, true) !== LOCAL_SIGNATURE) throw unreadable();
  const extraStart = at + LOCAL_HEADER + view.getUint16(at + 26, true);
  const dataStart = extraStart + view.getUint16(at + 28, true);
  if (hasZip64Extra(entry.extra) || hasZip64Extra(bytes.subarray(extraStart, dataStart))) {
    throw tooBig('The archive uses zip64, which is not accepted');
  }
  const packed = view.getUint32(at + 18, true);
  const size = view.getUint32(at + 22, true);
  const deferred = (view.getUint16(at + 6, true) & DATA_DESCRIPTOR_FLAG) !== 0;
  const sameSizes = packed === entry.packed && size === entry.size;
  if (!sameSizes && !(deferred && packed === 0 && size === 0)) throw unreadable();
  if (view.getUint16(at + 8, true) !== DEFLATED) return entry.size;
  const real = inflatedSize(bytes.subarray(dataStart), entry.size);
  if (real !== entry.size) throw unreadable();
  return real;
}

/** Archives already checked by assertInflatedLimits (the same bytes are read several times per upload). */
const inflatedChecked = new WeakSet<Uint8Array>();

/**
 * The declared sizes cannot be trusted: the workbook reader inflates each part to whatever its stream really holds. So every
 * part is inflated here first, bounded by its declared size (a zip bomb stops at that size, it never fills memory), and the
 * archive is refused when a real size differs from the declared one, when two entries share a local header, or when the
 * real total passes MAX_UNCOMPRESSED_BYTES. Call after assertArchiveLimits.
 */
export function assertInflatedLimits(bytes: Uint8Array): void {
  if (inflatedChecked.has(bytes)) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = centralEntries(bytes, view);
  if (new Set(entries.map((entry) => entry.localOffset)).size !== entries.length) throw unreadable();
  let total = 0;
  for (const entry of entries) {
    total += assertEntry(bytes, view, entry);
    if (total > MAX_UNCOMPRESSED_BYTES) throw tooBig(`The archive expands to more than ${MAX_UNCOMPRESSED_BYTES / (1024 * 1024)} MB`);
  }
  inflatedChecked.add(bytes);
}
