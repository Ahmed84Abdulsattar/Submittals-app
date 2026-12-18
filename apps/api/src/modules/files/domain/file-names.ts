/**
 * Safe file handling of attachments (security review M3, docs/api/contracts-v2-impact.md section 16): the content type
 * comes from the extension allow-list and never from the client. Names: src/platform/file-name/.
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
