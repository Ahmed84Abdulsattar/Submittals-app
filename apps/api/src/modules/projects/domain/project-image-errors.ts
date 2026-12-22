import { ProjectsError } from './errors';

/** Typed failures of the project photo (D43). The HTTP layer maps each `code` to a problem (http/projects-problems.ts). */

/** No `file` part in the upload. HTTP 400 on `file`. */
export class ProjectImageFileMissingError extends ProjectsError {
  readonly code = 'PROJECT_IMAGE_FILE_MISSING';

  constructor() {
    super('Send the photo in a "file" form field.');
    this.name = 'ProjectImageFileMissingError';
  }
}

/** The bytes are not a JPEG, PNG or WebP (an SVG, a renamed .exe...), whatever the name or header said. HTTP 400. */
export class ProjectImageTypeNotAllowedError extends ProjectsError {
  readonly code = 'PROJECT_IMAGE_TYPE_NOT_ALLOWED';

  constructor() {
    super('The photo must be a JPG, PNG or WebP image.');
    this.name = 'ProjectImageTypeNotAllowedError';
  }
}

/** The upload is larger than the photo limit. HTTP 400. */
export class ProjectImageTooLargeError extends ProjectsError {
  readonly code = 'PROJECT_IMAGE_TOO_LARGE';

  constructor(readonly maxBytes: number) {
    super(`The photo is larger than ${Math.round(maxBytes / (1024 * 1024))} MB.`);
    this.name = 'ProjectImageTooLargeError';
  }
}

/** The image declares more pixels than the decoder may open (decompression-bomb guard). HTTP 400. */
export class ProjectImageTooManyPixelsError extends ProjectsError {
  readonly code = 'PROJECT_IMAGE_TOO_MANY_PIXELS';

  constructor(readonly maxPixels: number) {
    super(`The photo has more than ${Math.round(maxPixels / 1_000_000)} megapixels. Send a smaller photo.`);
    this.name = 'ProjectImageTooManyPixelsError';
  }
}

/** The bytes start like an image but cannot be decoded (truncated, corrupt). HTTP 400. */
export class ProjectImageUnreadableError extends ProjectsError {
  readonly code = 'PROJECT_IMAGE_UNREADABLE';

  constructor() {
    super('The photo could not be read. Send another JPG, PNG or WebP file.');
    this.name = 'ProjectImageUnreadableError';
  }
}

/** The project has no photo (GET, focal point, remove). HTTP 404. */
export class ProjectImageNotFoundError extends ProjectsError {
  readonly code = 'PROJECT_IMAGE_NOT_FOUND';

  constructor(readonly projectId: string) {
    super('The project has no photo.');
    this.name = 'ProjectImageNotFoundError';
  }
}
