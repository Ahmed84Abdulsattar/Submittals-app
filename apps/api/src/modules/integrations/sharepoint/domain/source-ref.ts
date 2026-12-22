import { InvalidSourceRefError } from './errors';

/** Opaque reference to a file version that `SourceFilesPort.download` understands. */
export type SourceRef =
  | { readonly kind: 'sharepoint'; readonly itemId: string }
  | { readonly kind: 'upload'; readonly key: string };

export const sharepointRef = (itemId: string): string => `sp:${itemId}`;
export const uploadRef = (key: string): string => `upload:${key}`;

/** Where the upload store keeps the bytes of an `upload:<key>` reference behind the StoragePort (the one place). */
export const UPLOAD_STORAGE_PREFIX = 'log-uploads/';

/**
 * StoragePort key of the bytes behind a reference: `upload:<key>` -> `log-uploads/<key>`. Null for a SharePoint
 * reference (no copy of ours) or anything that is not a reference, so a caller removing bytes never guesses.
 */
export function uploadStorageKey(ref: string): string | null {
  const prefix = 'upload:';
  if (!ref.startsWith(prefix) || ref.length === prefix.length) return null;
  return `${UPLOAD_STORAGE_PREFIX}${ref.slice(prefix.length)}`;
}

/**
 * Notes about uploads are rows of `upload_notes` (importing's table, ADR-0032 A1) under this prefix, with the uploader in
 * the value: the row-level policy of that table lets a user write only such rows, and only their own.
 */
export const UPLOAD_NOTE_PREFIX = 'legacy-upload.';

export function parseSourceRef(ref: string): SourceRef {
  const colon = ref.indexOf(':');
  const prefix = colon < 0 ? '' : ref.slice(0, colon);
  const value = colon < 0 ? '' : ref.slice(colon + 1);
  if (value === '' || value.length > 300) throw new InvalidSourceRefError(ref);
  if (prefix === 'sp') return { kind: 'sharepoint', itemId: value };
  if (prefix === 'upload') return { kind: 'upload', key: value };
  throw new InvalidSourceRefError(ref);
}
