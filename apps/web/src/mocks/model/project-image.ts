import {
  DEFAULT_PROJECT_IMAGE_FOCAL,
  MAX_PROJECT_IMAGE_BYTES,
  MAX_PROJECT_IMAGE_PIXELS,
  projectImagePath,
  type ProblemCode,
  type ProjectImage,
  type ProjectImageFocal,
  type ProjectImageSize,
} from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { renderRenditions } from '../images/renditions';
import { sniffImage } from '../images/sniff';
import { MockProblem } from '../problem';
import type { StoredProject } from '../stored';
import type { StoredProjectImage } from '../stored-image';

/**
 * The project photo of the mock (D43), with the backend's rules and sentences: size first (413), then the type from
 * the bytes (415), then the header and the decoder (422). Bytes live as blobs next to the project.
 */

const MB = 1024 * 1024;

export const PROJECT_IMAGE_SIZES: readonly ProjectImageSize[] = ['banner', 'thumb'];

export const imageBlobKey = (projectId: string, size: ProjectImageSize): string =>
  `project-image:${projectId}:${size}`;

/** A refusal with the rule id in `errors[0].code`, like the API's domain errors. */
const refusal = (code: ProblemCode, rule: string, message: string) =>
  new MockProblem(code, message, [{ path: 'file', message, code: rule }]);

export const noImage = () =>
  new MockProblem('NOT_FOUND', 'The project has no photo.', [
    { path: '', message: 'The project has no photo.', code: 'PROJECT_IMAGE_NOT_FOUND' },
  ]);

export const missingFile = () =>
  new MockProblem('VALIDATION_FAILED', 'Send the photo in a "file" form field.', [
    {
      path: 'file',
      message: 'Send the photo in a "file" form field.',
      code: 'PROJECT_IMAGE_FILE_MISSING',
    },
  ]);

/** The photo as the project shapes carry it; null when there is none. */
export function projectImageOf(project: StoredProject): ProjectImage | null {
  const image = project.image;
  if (image === undefined || image === null) return null;
  return {
    url: projectImagePath(project.id, 'banner', image.version),
    thumbUrl: projectImagePath(project.id, 'thumb', image.version),
    focalX: image.focalX,
    focalY: image.focalY,
    width: image.banner.width,
    height: image.banner.height,
    updatedAt: image.updatedAt,
  };
}

async function checkedSource(file: Blob) {
  if (file.size > MAX_PROJECT_IMAGE_BYTES)
    throw refusal(
      'PAYLOAD_TOO_LARGE',
      'PROJECT_IMAGE_TOO_LARGE',
      `The photo is larger than ${MAX_PROJECT_IMAGE_BYTES / MB} MB.`,
    );
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffImage(bytes);
  if (sniffed.kind === 'not-allowed')
    throw refusal(
      'UNSUPPORTED_MEDIA_TYPE',
      'PROJECT_IMAGE_TYPE_NOT_ALLOWED',
      'The photo must be a JPG, PNG or WebP image.',
    );
  if (sniffed.kind === 'unreadable') throw unreadable();
  if (sniffed.width * sniffed.height > MAX_PROJECT_IMAGE_PIXELS)
    throw refusal(
      'IMAGE_INVALID',
      'PROJECT_IMAGE_TOO_MANY_PIXELS',
      `The photo has more than ${MAX_PROJECT_IMAGE_PIXELS / 1_000_000} megapixels. Send a smaller photo.`,
    );
  return { bytes, source: sniffed };
}

const unreadable = () =>
  refusal(
    'IMAGE_INVALID',
    'PROJECT_IMAGE_UNREADABLE',
    'The photo could not be read. Send another JPG, PNG or WebP file.',
  );

/** PUT: checks, re-encodes and stores the photo (replacing any); the focal point starts at the default. */
export async function storeProjectImage(
  ctx: HandlerContext,
  project: StoredProject,
  file: Blob,
): Promise<StoredProject> {
  const { bytes, source } = await checkedSource(file);
  const renditions = await renderRenditions(bytes, source);
  if (renditions === null) throw unreadable();
  for (const size of PROJECT_IMAGE_SIZES)
    await ctx.db.putBlob(imageBlobKey(project.id, size), renditions[size].bytes);
  const image: StoredProjectImage = {
    version: (project.image?.version ?? 0) + 1,
    ...DEFAULT_PROJECT_IMAGE_FOCAL,
    updatedAt: ctx.nowIso(),
    banner: rendition(renditions.banner),
    thumb: rendition(renditions.thumb),
  };
  const next = { ...project, image };
  await ctx.db.saveProject(next);
  return next;
}

const rendition = (r: { contentType: string; width: number; height: number }) => ({
  contentType: r.contentType,
  width: r.width,
  height: r.height,
});

/** PATCH: moves the focal point; bytes and version stay. */
export async function refocusProjectImage(
  ctx: HandlerContext,
  project: StoredProject,
  focal: ProjectImageFocal,
): Promise<StoredProject> {
  if (project.image === undefined || project.image === null) throw noImage();
  const next = { ...project, image: { ...project.image, ...focal, updatedAt: ctx.nowIso() } };
  await ctx.db.saveProject(next);
  return next;
}

/** DELETE: the bytes and the photo go. */
export async function removeProjectImage(
  ctx: HandlerContext,
  project: StoredProject,
): Promise<void> {
  if (project.image === undefined || project.image === null) throw noImage();
  for (const size of PROJECT_IMAGE_SIZES) await ctx.db.deleteBlob(imageBlobKey(project.id, size));
  await ctx.db.saveProject({ ...project, image: null });
}
