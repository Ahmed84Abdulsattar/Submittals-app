import { z } from 'zod';
import { IsoDateTimeSchema } from './common';

/**
 * Project photo (D43): one per project, set by admins only (`projects:image`), re-encoded by the server (metadata
 * stripped) and stored behind the StoragePort (ADR-0008). Two renditions: `banner` (dashboard banner, portfolio mosaic,
 * at most 1920 px on the long side) and `thumb` (Projects table, project switcher, command palette, at most 320 px).
 * Never enlarged, aspect kept: the UI crops with `object-fit: cover` and the focal point.
 *
 * PUT    /projects/{projectId}/image   multipart, one `file` part -> ProjectImage (200). Replaces any photo; the focal
 *                                      point starts at the default.
 * PATCH  /projects/{projectId}/image   ProjectImageFocal -> ProjectImage. Bytes and `v` stay the same.
 * DELETE /projects/{projectId}/image   204. 404 when there is no photo.
 * GET    /projects/{projectId}/image?size=banner|thumb&v=...   the bytes (any signed-in user who can see the project).
 *        Content-Type image/webp (the mock may answer the uploaded jpeg / png), `X-Content-Type-Options: nosniff`,
 *        `Content-Disposition: inline`, a strong `ETag`; `If-None-Match` -> 304. `Cache-Control: private,
 *        max-age=31536000, immutable` when `v` names the current version, else `private, no-cache`.
 *
 * Refusals of an upload (problem+json, `errors[0].code` = the rule):
 * 413 PAYLOAD_TOO_LARGE / PROJECT_IMAGE_TOO_LARGE, 415 UNSUPPORTED_MEDIA_TYPE / PROJECT_IMAGE_TYPE_NOT_ALLOWED (the
 * bytes are not JPEG, PNG or WebP, whatever the name or part header say), 422 IMAGE_INVALID / PROJECT_IMAGE_UNREADABLE
 * (looks like an image, cannot be decoded) or PROJECT_IMAGE_TOO_MANY_PIXELS, 400 VALIDATION_FAILED /
 * PROJECT_IMAGE_FILE_MISSING. Deleting a project deletes its photo.
 */

/** Upload types (detected from the first bytes). */
export const PROJECT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ProjectImageTypeSchema = z.enum(PROJECT_IMAGE_TYPES);
/** Largest upload: 5 MB. */
export const MAX_PROJECT_IMAGE_BYTES = 5 * 1024 * 1024;
/** Decompression-bomb guard: more declared pixels than this is refused (422 PROJECT_IMAGE_TOO_MANY_PIXELS). */
export const MAX_PROJECT_IMAGE_PIXELS = 50_000_000;
/** Longest side of each rendition in pixels. */
export const PROJECT_IMAGE_MAX_SIDE = { banner: 1920, thumb: 320 } as const;
/** Focal point of a new photo (fractions of width and height; a bit above the middle suits building photos). */
export const DEFAULT_PROJECT_IMAGE_FOCAL = { focalX: 0.5, focalY: 0.35 } as const;

export const ProjectImageSizeSchema = z.enum(['banner', 'thumb']);

const Fraction = z.number().min(0).max(1);

/** The photo of a project as every project shape carries it (`image: null` = no photo). */
export const ProjectImageSchema = z.object({
  /** Same-origin API path of the banner rendition with the version query: `/api/projects/{id}/image?size=banner&v=3`. */
  url: z.string().min(1),
  /** Same path with `size=thumb`. */
  thumbUrl: z.string().min(1),
  /** Focal point as fractions of width and height (0 = left / top): use as `object-position: X% Y%`. */
  focalX: Fraction,
  focalY: Fraction,
  /** Pixel size of the banner rendition. */
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  /** Last upload or focal-point change. */
  updatedAt: IsoDateTimeSchema,
});

/** PATCH /projects/{projectId}/image. */
export const ProjectImageFocalSchema = z.strictObject({ focalX: Fraction, focalY: Fraction });

/** GET /projects/{projectId}/image. `v` is the cache buster from the urls (opaque, only compared). */
export const ProjectImageQuerySchema = z.strictObject({
  size: ProjectImageSizeSchema.default('banner'),
  v: z.string().max(64).optional(),
});

/** Same-origin path of one rendition (what `url` / `thumbUrl` hold). */
export function projectImagePath(
  projectId: string,
  size: ProjectImageSize,
  version: string | number,
): string {
  const query = new URLSearchParams({ size, v: String(version) });
  return `/api/projects/${encodeURIComponent(projectId)}/image?${query.toString()}`;
}

export type ProjectImageType = z.infer<typeof ProjectImageTypeSchema>;
export type ProjectImageSize = z.infer<typeof ProjectImageSizeSchema>;
export type ProjectImage = z.infer<typeof ProjectImageSchema>;
export type ProjectImageFocal = z.infer<typeof ProjectImageFocalSchema>;
export type ProjectImageQuery = z.infer<typeof ProjectImageQuerySchema>;
