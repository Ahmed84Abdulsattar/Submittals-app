import type { ProjectImageQuery } from '@innovo/contracts';
import { Inject, Injectable } from '@nestjs/common';
import {
  PROJECT_IMAGE_CONTENT_TYPE,
  ProjectImageNotFoundError,
  etagMatches,
  projectImageETag,
  projectImageVersionTag,
} from '../domain';
import {
  PROJECT_IMAGE_BYTES,
  PROJECT_IMAGE_REPOSITORY,
  type ProjectImageBytes,
  type ProjectImageRepository,
} from './project-image-ports';

/** A versioned URL never changes its bytes; any other request revalidates with the ETag every time. */
const IMMUTABLE = 'private, max-age=31536000, immutable';
const REVALIDATE = 'private, no-cache';

export interface ProjectImageRequest extends ProjectImageQuery {
  readonly ifNoneMatch: string | undefined;
}

interface Validators {
  readonly etag: string;
  readonly cacheControl: string;
}

export type ProjectImageReply =
  | (Validators & { readonly kind: 'not-modified' })
  | (Validators & { readonly kind: 'image'; readonly bytes: Uint8Array; readonly contentType: string });

/**
 * GET /projects/{projectId}/image (`projects:read`; the guard already limits it to users who can see the project):
 * one rendition with a strong ETag. `If-None-Match` with the current tag answers 304 without reading the bytes.
 */
@Injectable()
export class GetProjectImage {
  constructor(
    @Inject(PROJECT_IMAGE_REPOSITORY) private readonly images: ProjectImageRepository,
    @Inject(PROJECT_IMAGE_BYTES) private readonly bytes: ProjectImageBytes,
  ) {}

  async execute(projectId: string, request: ProjectImageRequest): Promise<ProjectImageReply> {
    const image = await this.images.find(projectId);
    if (image === null) throw new ProjectImageNotFoundError(projectId);
    const tag = projectImageVersionTag(image.id, image.version);
    const validators: Validators = {
      etag: projectImageETag(tag, request.size),
      cacheControl: request.v === tag ? IMMUTABLE : REVALIDATE,
    };
    if (etagMatches(request.ifNoneMatch, validators.etag)) return { kind: 'not-modified', ...validators };
    const bytes = await this.bytes.get(request.size === 'banner' ? image.bannerKey : image.thumbnailKey);
    if (bytes === null) throw new ProjectImageNotFoundError(projectId);
    return { kind: 'image', bytes, contentType: PROJECT_IMAGE_CONTENT_TYPE, ...validators };
  }
}
