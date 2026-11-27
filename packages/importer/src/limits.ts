/**
 * Resource limits for uploaded workbooks (security review S-M1). The file is untrusted: a crafted
 * `<dimension ref="A1:XFD1048576">` or a zip bomb must not freeze the tab or the worker.
 * The UI pre-checks `MAX_IMPORT_BYTES` and the file name before reading the file.
 */
export const MAX_IMPORT_BYTES = 15 * 1024 * 1024;

/** Rows read per sheet. The real logs have ~1,400 rows; anything beyond this is cut and reported. */
export const MAX_ROWS_PER_SHEET = 50_000;

export const IMPORT_LIMIT_CODES = {
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  NOT_XLSX: 'NOT_XLSX',
  ARCHIVE_LIMITS_EXCEEDED: 'ARCHIVE_LIMITS_EXCEEDED',
  TOO_MANY_ROWS: 'TOO_MANY_ROWS',
} as const;

export type ImportLimitCode = (typeof IMPORT_LIMIT_CODES)[keyof typeof IMPORT_LIMIT_CODES];

/** Thrown when the file as a whole cannot be read. TOO_MANY_ROWS is not thrown: it is reported per sheet. */
export class ImportLimitError extends Error {
  constructor(readonly code: ImportLimitCode, message: string) {
    super(message);
    this.name = 'ImportLimitError';
  }
}

/** An .xlsx is a zip archive: it starts with the local file header signature PK 03 04. */
export function hasZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** Throws ImportLimitError when the bytes are too big or are not a zip archive. */
export function assertReadable(bytes: Uint8Array): void {
  if (bytes.length > MAX_IMPORT_BYTES) {
    throw new ImportLimitError('FILE_TOO_LARGE', `The file is larger than ${MAX_IMPORT_BYTES / (1024 * 1024)} MB`);
  }
  if (!hasZipSignature(bytes)) {
    throw new ImportLimitError('NOT_XLSX', 'The file is not an .xlsx workbook');
  }
}
