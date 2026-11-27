/** D43 upload rules as the API enforces them (packages/contracts project-image.ts): JPG, PNG or WebP up to 5 MB. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export interface PhotoRules {
  /** MIME types accepted (default JPG, PNG, WebP). */
  accept?: readonly string[];
  /** Largest file in bytes (default 5 MB). */
  maxBytes?: number;
}

const MB = 1024 * 1024;

/** "5 MB", "7.2 MB", "820 KB". */
export function formatFileSize(bytes: number): string {
  if (bytes >= MB) {
    const mb = bytes / MB;
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "JPG, PNG or WebP" from the MIME list. */
export function typeList(accept: readonly string[]): string {
  const names = accept.map((t) => {
    const sub = t.split('/')[1] ?? t;
    if (sub === 'jpeg') return 'JPG';
    if (sub === 'webp') return 'WebP';
    return sub.toUpperCase();
  });
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

/** The size / type hint under the picker: "JPG, PNG or WebP, up to 5 MB". */
export function photoHint(rules: PhotoRules = {}): string {
  return `${typeList(rules.accept ?? PHOTO_TYPES)}, up to ${formatFileSize(rules.maxBytes ?? PHOTO_MAX_BYTES)}`;
}

/**
 * The first rule a chosen file breaks, as the message to show, or null when it may be uploaded. The server checks the
 * bytes again (the type here is only what the browser reports); this just saves a round trip.
 */
export function validatePhotoFile(
  file: Pick<File, 'type' | 'size'>,
  rules: PhotoRules = {},
): string | null {
  const accept = rules.accept ?? PHOTO_TYPES;
  const maxBytes = rules.maxBytes ?? PHOTO_MAX_BYTES;
  if (!accept.includes(file.type)) return `Choose a ${typeList(accept)} photo.`;
  if (file.size > maxBytes) {
    return `This photo is ${formatFileSize(file.size)}. Choose one up to ${formatFileSize(maxBytes)}.`;
  }
  return null;
}
