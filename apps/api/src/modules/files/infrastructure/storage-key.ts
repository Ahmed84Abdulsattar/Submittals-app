const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const MAX_KEY_LENGTH = 400;

/** A storage key is not made of safe `/`-separated segments (no `..`, no absolute path, no odd characters). */
export class InvalidStorageKeyError extends Error {
  constructor(readonly key: string) {
    super(`"${key}" is not a valid storage key`);
    this.name = 'InvalidStorageKeyError';
  }
}

/** The segments of a key, or throws: every adapter validates before it touches a disk or a URL. */
export function storageKeySegments(key: string): string[] {
  const segments = key.split('/');
  const valid =
    key.length <= MAX_KEY_LENGTH &&
    segments.every((s) => SEGMENT.test(s) && !s.includes('..'));
  if (!valid) throw new InvalidStorageKeyError(key);
  return segments;
}
