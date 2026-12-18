/**
 * File names of uploads and downloads (security review M3): cut down to `[A-Za-z0-9._-]`, and a download is always an
 * attachment.
 */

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

/** `attachment; filename="..."; filename*=UTF-8''...` (RFC 6266 / RFC 5987). */
export function contentDisposition(name: string): string {
  const safe = safeFileName(name);
  return `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}
