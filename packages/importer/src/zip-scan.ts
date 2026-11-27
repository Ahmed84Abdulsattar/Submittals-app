import { ImportLimitError } from './limits';
import { isVbaPart, macroWorkbook } from './macros';

/** Limits on what the archive declares, checked before anything is inflated (security review H2, zip bomb). */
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
