/**
 * Content check of an attachment: the bytes must really be the type the extension promises, by their magic bytes,
 * never by the name or the client's declaration alone. Pure: no platform APIs (UTF-8 is validated by hand; zip part
 * names are read from the central directory, never compressed).
 */

/** Why the bytes were refused; the HTTP layer shows it as the rule code of the 415. */
export type ContentRefusal = 'CONTENT_MISMATCH' | 'MACRO_ENABLED' | 'TEXT_NOT_PLAIN';

const OOXML_MAIN_PART: Readonly<Record<string, string>> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word/document.xml',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xl/workbook.xml',
};

/** The first bytes of each file type the app accepts (WebP: RIFF at 0, WEBP at 8). */
export const FILE_SIGNATURES = {
  PNG: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  JPEG: [0xff, 0xd8, 0xff],
  ZIP_LOCAL: [0x50, 0x4b, 0x03, 0x04],
  /** "%PDF-" */
  PDF: [0x25, 0x50, 0x44, 0x46, 0x2d],
  RIFF: [0x52, 0x49, 0x46, 0x46],
  WEBP: [0x57, 0x45, 0x42, 0x50],
} as const satisfies Record<string, readonly number[]>;
const { PNG, JPEG, ZIP_LOCAL, PDF } = FILE_SIGNATURES;
/** Readers accept the PDF header anywhere in the first 1024 bytes (ISO 32000 implementation note). */
const PDF_HEADER_WINDOW = 1024;
const MACRO_PART = 'vbaproject.bin';

/** True when `bytes` hold `magic` at offset `at`. */
export const startsWithBytes = (bytes: Uint8Array, magic: readonly number[], at = 0): boolean =>
  bytes.length >= at + magic.length && magic.every((value, i) => bytes[at + i] === value);

function isPdf(bytes: Uint8Array): boolean {
  const last = Math.min(bytes.length - PDF.length, PDF_HEADER_WINDOW - PDF.length);
  for (let at = 0; at <= last; at++) if (startsWithBytes(bytes, PDF, at)) return true;
  return false;
}

/** Lead byte of a UTF-8 sequence: continuation bytes needed and the smallest code point (no overlong forms). */
function sequenceOf(lead: number): { readonly need: number; readonly min: number } | null {
  if (lead >= 0xc2 && lead <= 0xdf) return { need: 1, min: 0x80 };
  if (lead >= 0xe0 && lead <= 0xef) return { need: 2, min: 0x800 };
  if (lead >= 0xf0 && lead <= 0xf4) return { need: 3, min: 0x10000 };
  return null;
}

/** Strict UTF-8 (RFC 3629): no overlong forms, no surrogates, nothing above U+10FFFF. */
export function isUtf8(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length) {
    const lead = bytes[i] ?? 0;
    if (lead < 0x80) {
      i++;
      continue;
    }
    const sequence = sequenceOf(lead);
    if (sequence === null) return false;
    let point = lead & (0x3f >> sequence.need);
    for (let k = 1; k <= sequence.need; k++) {
      const next = bytes[i + k];
      if (next === undefined || (next & 0xc0) !== 0x80) return false;
      point = (point << 6) | (next & 0x3f);
    }
    if (point < sequence.min || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return false;
    i += sequence.need + 1;
  }
  return true;
}

/** Valid UTF-8 (a BOM is fine) without NUL bytes: UTF-16 text and binaries are refused. */
const isPlainText = (bytes: Uint8Array): boolean => !bytes.includes(0) && isUtf8(bytes);

/** Bytes as Latin-1 text, lower case (zip part names; only their ASCII part matters). */
function lowerLatin1(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text.toLowerCase();
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const EOCD_MIN = 22;
const MAX_COMMENT = 0xffff;
const CENTRAL_HEADER = 46;

/** The part names of a zip archive from its central directory, lower case; null when the archive is not readable. */
export function zipPartNames(bytes: Uint8Array): string[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let at = bytes.length - EOCD_MIN; at >= Math.max(0, bytes.length - EOCD_MIN - MAX_COMMENT); at--) {
    if (view.getUint32(at, true) === EOCD_SIGNATURE) {
      end = at;
      break;
    }
  }
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    if (at + CENTRAL_HEADER > bytes.length || view.getUint32(at, true) !== CENTRAL_SIGNATURE) return null;
    const nameLength = view.getUint16(at + 28, true);
    if (at + CENTRAL_HEADER + nameLength > bytes.length) return null;
    names.push(lowerLatin1(bytes.subarray(at + CENTRAL_HEADER, at + CENTRAL_HEADER + nameLength)));
    at += CENTRAL_HEADER + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return names;
}

/** Case-insensitive search of an ASCII name anywhere in the bytes (local file headers too, not only the directory). */
function containsAscii(bytes: Uint8Array, lowerName: string): boolean {
  const first = lowerName.charCodeAt(0);
  for (let at = 0; at <= bytes.length - lowerName.length; at++) {
    if ((bytes[at] ?? 0) !== first && (bytes[at] ?? 0) !== first - 32) continue;
    let i = 1;
    while (i < lowerName.length && ((bytes[at + i] ?? 0) | 0x20) === lowerName.charCodeAt(i)) i++;
    if (i === lowerName.length) return true;
  }
  return false;
}

/** A .docx / .xlsx: a zip with the OOXML parts of its type and no VBA project (macro-enabled .docm / .xlsm renamed). */
function checkOoxml(bytes: Uint8Array, mainPart: string): ContentRefusal | null {
  if (!startsWithBytes(bytes, ZIP_LOCAL)) return 'CONTENT_MISMATCH';
  // Part names are stored uncompressed, in the central directory and in each local header: a raw search finds both.
  if (containsAscii(bytes, MACRO_PART)) return 'MACRO_ENABLED';
  const names = zipPartNames(bytes);
  if (names === null) return 'CONTENT_MISMATCH';
  return names.includes('[content_types].xml') && names.includes(mainPart) ? null : 'CONTENT_MISMATCH';
}

/**
 * Null when the bytes are what `contentType` (from the extension allow-list) promises, else the refusal. An unknown
 * content type is refused: the allow-list and this check must grow together.
 */
export function checkFileContent(contentType: string, bytes: Uint8Array): ContentRefusal | null {
  const mainPart = OOXML_MAIN_PART[contentType];
  if (mainPart !== undefined) return checkOoxml(bytes, mainPart);
  switch (contentType) {
    case 'application/pdf':
      return isPdf(bytes) ? null : 'CONTENT_MISMATCH';
    case 'image/png':
      return startsWithBytes(bytes, PNG) ? null : 'CONTENT_MISMATCH';
    case 'image/jpeg':
      return startsWithBytes(bytes, JPEG) ? null : 'CONTENT_MISMATCH';
    case 'text/plain':
      return isPlainText(bytes) ? null : 'TEXT_NOT_PLAIN';
    default:
      return 'CONTENT_MISMATCH';
  }
}
