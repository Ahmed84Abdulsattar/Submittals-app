import { HttpResponse } from 'msw/http';

/**
 * Safe file downloads (security review M3): the file name is cut down to `[A-Za-z0-9._-]`, the content type is never
 * taken from the client, and `X-Content-Type-Options: nosniff` stops the browser from guessing another type.
 * The backend keeps the same rules.
 */

/** Extension to content type: the allow-list of attachments (docs/api section 6). */
export const ALLOWED_EXTENSIONS: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  txt: 'text/plain',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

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

/** The content type for a file name by its extension; undefined when it is not on the allow-list. */
export function contentTypeOf(fileName: string): string | undefined {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  return ALLOWED_EXTENSIONS[extension];
}

/** `attachment; filename="..."; filename*=UTF-8''...` (RFC 6266 / RFC 5987). */
export function contentDisposition(name: string): string {
  const safe = safeFileName(name);
  return `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}

/** A download answer: attachment disposition, fixed content type, nosniff. */
export function downloadResponse(bytes: Uint8Array, contentType: string, name: string): Response {
  return new HttpResponse(bytes, {
    headers: {
      'content-type': contentType,
      'content-disposition': contentDisposition(name),
      'x-content-type-options': 'nosniff',
    },
  });
}
