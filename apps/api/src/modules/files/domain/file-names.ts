/**
 * Safe file handling of attachments and downloads (security review M3, docs/api/contracts-v2-impact.md section 16):
 * the stored name is cut down to `[A-Za-z0-9._-]`, the content type comes from the extension allow-list and never
 * from the client, and downloads are always attachments with `nosniff`. The mock API (apps/web/src/mocks/download.ts)
 * follows the same rules.
 */

/** Extension to content type: the allow-list of attachments. */
export const ALLOWED_EXTENSIONS: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  txt: 'text/plain',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const ALLOWED_TYPES: ReadonlySet<string> = new Set(Object.values(ALLOWED_EXTENSIONS));

const MAX_NAME_LENGTH = 100;

/** Only `[A-Za-z0-9._-]` survive; no path parts, no leading dots, never empty. */
export function safeFileName(name: string, fallback = 'file'): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^\.+/, '')
    .slice(-MAX_NAME_LENGTH);
  return cleaned === '' ? fallback : cleaned;
}

/** The content type of a file name by its extension; undefined when the extension is not on the allow-list. */
export function contentTypeOf(fileName: string): string | undefined {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return undefined;
  return ALLOWED_EXTENSIONS[fileName.slice(dot + 1).toLowerCase()];
}

/**
 * Whether a content type the client sent may be accepted: empty (browsers send nothing for unknown types) or on the
 * allow-list. The stored type is always the one of the extension, this only refuses obviously wrong declarations.
 */
export function isAllowedClientType(declared: string): boolean {
  return declared === '' || ALLOWED_TYPES.has(declared);
}

/** `attachment; filename="..."; filename*=UTF-8''...` (RFC 6266 / RFC 5987). */
export function contentDisposition(name: string): string {
  const safe = safeFileName(name);
  return `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}
