import { randomUUID } from 'node:crypto';
import { MAX_PROJECT_IMAGE_BYTES, type ProjectImage, type ProjectImageFocal } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import {
  PROJECT_IMAGE_SIZES,
  ProjectImageFileMissingError,
  ProjectImageNotFoundError,
  ProjectImageTooLargeError,
  ProjectImageTypeNotAllowedError,
  ProjectNotFoundError,
  detectImageType,
  projectImageKey,
  type ProjectImageSize,
} from '../domain';
import { PROJECTS_AUDIT_TRAIL, PROJECTS_UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from './ports';
import {
  IMAGE_RENDERER,
  PROJECT_IMAGE_BYTES,
  PROJECT_IMAGE_REPOSITORY,
  type ImageRenderer,
  type ProjectImageBytes,
  type ProjectImageRenditions,
  type ProjectImageRepository,
  type SavedProjectImage,
  type StoredProjectImage,
} from './project-image-ports';
import { toProjectImage } from './project-image-presenter';

export interface SetProjectImageInput {
  readonly projectId: string;
  readonly actorId: string;
  /** The `file` part; its name and declared type are ignored (the type comes from the bytes). */
  readonly bytes: Uint8Array | undefined;
}

const keysOf = (image: StoredProjectImage): string[] => [image.bannerKey, image.thumbnailKey];

/** Size first (cheap), then the magic bytes: an SVG or a renamed .exe never reaches the decoder. */
function checkedUpload(bytes: Uint8Array | undefined): { bytes: Uint8Array; sourceType: string } {
  if (bytes === undefined) throw new ProjectImageFileMissingError();
  if (bytes.byteLength > MAX_PROJECT_IMAGE_BYTES) throw new ProjectImageTooLargeError(MAX_PROJECT_IMAGE_BYTES);
  const sourceType = detectImageType(bytes);
  if (sourceType === null) throw new ProjectImageTypeNotAllowedError();
  return { bytes, sourceType };
}

/**
 * PUT /projects/{projectId}/image (admin, `projects:image`): re-encodes the upload to WebP renditions, stores them under
 * new project-scoped keys, records the row + `project.image.set` in one unit of work, THEN removes the old bytes. A
 * failure before the commit removes the new bytes instead, so the photo shown is always whole.
 */
@Injectable()
export class SetProjectImage {
  constructor(
    @Inject(PROJECT_IMAGE_REPOSITORY) private readonly images: ProjectImageRepository,
    @Inject(PROJECT_IMAGE_BYTES) private readonly bytes: ProjectImageBytes,
    @Inject(IMAGE_RENDERER) private readonly renderer: ImageRenderer,
    @Inject(PROJECTS_AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(PROJECTS_UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: SetProjectImageInput): Promise<ProjectImage> {
    const upload = checkedUpload(input.bytes);
    const renditions = await this.renderer.render(upload.bytes);
    const uploadId = randomUUID();
    const keys = {
      banner: projectImageKey(input.projectId, uploadId, 'banner'),
      thumb: projectImageKey(input.projectId, uploadId, 'thumb'),
    };
    const saved = await this.storeAndRecord(input, keys, renditions, upload.sourceType);
    if (saved.previous !== null) await this.bytes.removeQuietly(keysOf(saved.previous));
    return toProjectImage(saved.image);
  }

  /** New bytes, then the row; any failure removes the new bytes again (nothing points at them). */
  private async storeAndRecord(
    input: SetProjectImageInput,
    keys: Record<ProjectImageSize, string>,
    renditions: ProjectImageRenditions,
    sourceType: string,
  ): Promise<SavedProjectImage> {
    try {
      for (const size of PROJECT_IMAGE_SIZES) await this.bytes.put(keys[size], renditions[size].bytes);
      return await this.record(input, keys, renditions, sourceType);
    } catch (error) {
      await this.bytes.removeQuietly(Object.values(keys));
      throw error;
    }
  }

  private record(
    input: SetProjectImageInput,
    keys: Record<ProjectImageSize, string>,
    renditions: ProjectImageRenditions,
    sourceType: string,
  ): Promise<SavedProjectImage> {
    const at = this.clock.now();
    return this.unitOfWork.run(async () => {
      const saved = await this.images.save({ projectId: input.projectId, keys, renditions, uploadedBy: input.actorId, at });
      if (saved === null) throw new ProjectNotFoundError(input.projectId);
      const { banner, thumb } = renditions;
      await this.audit.record({
        actorId: input.actorId,
        action: 'project.image.set',
        entityType: 'project',
        entityId: input.projectId,
        projectId: input.projectId,
        after: {
          at: at.toISOString(),
          replaced: saved.previous !== null,
          sourceType,
          sourceBytes: input.bytes?.byteLength ?? 0,
          banner: { width: banner.width, height: banner.height, bytes: banner.bytes.byteLength },
          thumb: { width: thumb.width, height: thumb.height, bytes: thumb.bytes.byteLength },
        },
      });
      return saved;
    });
  }
}

/** PATCH /projects/{projectId}/image (admin): moves the focal point only; the bytes and their version stay. */
@Injectable()
export class SetProjectImageFocus {
  constructor(@Inject(PROJECT_IMAGE_REPOSITORY) private readonly images: ProjectImageRepository) {}

  async execute(projectId: string, focal: ProjectImageFocal): Promise<ProjectImage> {
    const updated = await this.images.setFocalPoint(projectId, focal.focalX, focal.focalY);
    if (updated === null) throw new ProjectImageNotFoundError(projectId);
    return toProjectImage(updated);
  }
}

/** DELETE /projects/{projectId}/image (admin): the row and `project.image.removed` together, then the bytes. */
@Injectable()
export class RemoveProjectImage {
  constructor(
    @Inject(PROJECT_IMAGE_REPOSITORY) private readonly images: ProjectImageRepository,
    @Inject(PROJECT_IMAGE_BYTES) private readonly bytes: ProjectImageBytes,
    @Inject(PROJECTS_AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(PROJECTS_UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, actorId: string): Promise<void> {
    const removed = await this.unitOfWork.run(async () => {
      const image = await this.images.remove(projectId);
      if (image === null) throw new ProjectImageNotFoundError(projectId);
      await this.audit.record({
        actorId,
        action: 'project.image.removed',
        entityType: 'project',
        entityId: projectId,
        projectId,
        after: { at: this.clock.now().toISOString() },
      });
      return image;
    });
    await this.bytes.removeQuietly(keysOf(removed));
  }
}
