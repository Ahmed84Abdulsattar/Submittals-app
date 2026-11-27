import type { ProjectImageSize } from '../domain';

/** One re-encoded WebP rendition. */
export interface ImageRendition {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export type ProjectImageRenditions = Readonly<Record<ProjectImageSize, ImageRendition>>;

/**
 * Decodes an upload and writes fresh WebP renditions from its pixels (metadata and any payload dropped). Throws
 * `ProjectImageTooManyPixelsError` (decompression bomb) or `ProjectImageUnreadableError`.
 */
export interface ImageRenderer {
  render(bytes: Uint8Array): Promise<ProjectImageRenditions>;
}
export const IMAGE_RENDERER = Symbol('IMAGE_RENDERER');

/** The stored photo of a project (table project_images). */
export interface StoredProjectImage {
  readonly id: string;
  readonly projectId: string;
  readonly bannerKey: string;
  readonly thumbnailKey: string;
  readonly bannerWidth: number;
  readonly bannerHeight: number;
  readonly thumbnailWidth: number;
  readonly thumbnailHeight: number;
  readonly focalX: number;
  readonly focalY: number;
  /** Goes up by one whenever the bytes are replaced (database trigger): ETag and cache-buster. */
  readonly version: number;
  readonly uploadedAt: Date;
  /** Last upload or focal-point change. */
  readonly updatedAt: Date;
}

export interface NewProjectImage {
  readonly projectId: string;
  readonly keys: Readonly<Record<ProjectImageSize, string>>;
  readonly renditions: ProjectImageRenditions;
  readonly uploadedBy: string;
  readonly at: Date;
}

/** The photo now stored and the one it replaced (whose bytes go after the commit). */
export interface SavedProjectImage {
  readonly image: StoredProjectImage;
  readonly previous: StoredProjectImage | null;
}

export interface ProjectImageRepository {
  find(projectId: string): Promise<StoredProjectImage | null>;
  /**
   * Inside a unit of work: locks the project row (two replaces never both keep the same old keys), then creates the
   * photo or replaces the one there is (new keys, focal point back to the default). Null when the project is gone.
   */
  save(image: NewProjectImage): Promise<SavedProjectImage | null>;
  /** Null when the project has no photo. */
  setFocalPoint(projectId: string, focalX: number, focalY: number): Promise<StoredProjectImage | null>;
  /** Inside a unit of work: locks the project row like `save`, deletes the photo row, returns it (null: none). */
  remove(projectId: string): Promise<StoredProjectImage | null>;
  /** The photo of each project that has one (list pages). */
  findMany(projectIds: readonly string[]): Promise<Map<string, StoredProjectImage>>;
}
export const PROJECT_IMAGE_REPOSITORY = Symbol('PROJECT_IMAGE_REPOSITORY');

/** The photo bytes behind files' StoragePort. */
export interface ProjectImageBytes {
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  /** Best effort, after a commit: a key that cannot be removed is logged, never thrown. */
  removeQuietly(keys: readonly string[]): Promise<void>;
}
export const PROJECT_IMAGE_BYTES = Symbol('PROJECT_IMAGE_BYTES');
