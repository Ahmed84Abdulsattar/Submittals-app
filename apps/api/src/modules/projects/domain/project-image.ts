/**
 * Project photo rules (D43, ADR-0016). Pure: what an upload must be, where its renditions are stored and how a client
 * cache is validated. Sizes and limits are the contract's (`MAX_PROJECT_IMAGE_BYTES`, `PROJECT_IMAGE_MAX_SIDE`...);
 * re-encoding happens behind the `ImageRenderer` port.
 */

/** The upload types an admin may send, as detected from the first bytes (never from the name or the header). */
export type ProjectImageSourceType = 'image/jpeg' | 'image/png' | 'image/webp';

/** The two stored renditions: the dashboard banner / portfolio mosaic, and the small tile of lists and pickers. */
export type ProjectImageSize = 'banner' | 'thumb';

export const PROJECT_IMAGE_SIZES: readonly ProjectImageSize[] = ['banner', 'thumb'];

/** Every rendition is WebP: one re-encode strips EXIF / GPS / ICC text and anything appended to the file. */
export const PROJECT_IMAGE_CONTENT_TYPE = 'image/webp';

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0): boolean =>
  bytes.byteLength >= offset + signature.length && signature.every((b, i) => bytes[offset + i] === b);

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

/** The image type of the bytes by their magic number, or null (SVG, GIF, HEIC, an .exe renamed .png, text...). */
export function detectImageType(bytes: Uint8Array): ProjectImageSourceType | null {
  if (startsWith(bytes, JPEG)) return 'image/jpeg';
  if (startsWith(bytes, PNG)) return 'image/png';
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) return 'image/webp';
  return null;
}

/** StoragePort key of one rendition: project-scoped, a fresh `uploadId` per upload so a replace never overwrites. */
export function projectImageKey(projectId: string, uploadId: string, size: ProjectImageSize): string {
  return `projects/${projectId}/image/${uploadId}-${size}.webp`;
}

/**
 * Cache-buster (`v` of the image urls): the image row id AND its version, so a photo removed and uploaded again (a new
 * row, version 1 again) never reuses the URL of the old bytes that a browser may hold as immutable.
 */
export function projectImageVersionTag(imageId: string, version: number): string {
  return `${imageId}.${version}`;
}

/** Strong ETag of one rendition: changes whenever its bytes do. */
export function projectImageETag(versionTag: string, size: ProjectImageSize): string {
  return `"${versionTag}-${size}"`;
}

/** True when an `If-None-Match` header names the current ETag (weak comparison, RFC 9110 §13.1.2). */
export function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (ifNoneMatch === undefined || ifNoneMatch.trim() === '') return false;
  const strip = (tag: string): string => tag.trim().replace(/^W\//, '');
  return ifNoneMatch.split(',').some((tag) => tag.trim() === '*' || strip(tag) === strip(etag));
}
