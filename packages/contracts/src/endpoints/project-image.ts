import {
  ProjectImageFocalSchema,
  ProjectImageQuerySchema,
  ProjectImageSchema,
} from '../project-image';
import type { Endpoint } from './types';

const PATH = '/projects/{projectId}/image';

/** The project photo (D43, project-image.ts): admins set it, every user who can see the project gets the bytes. */
export const PROJECT_IMAGE_ENDPOINTS: readonly Endpoint[] = [
  {
    method: 'get',
    path: PATH,
    tag: 'Projects',
    summary:
      'Project photo bytes (banner or thumb). ETag + If-None-Match (304); immutable cache when `v` is current',
    access: 'projects:read',
    query: ProjectImageQuerySchema,
    file: true,
    fileTypes: ['image/webp', 'image/jpeg', 'image/png'],
  },
  {
    method: 'put',
    path: PATH,
    tag: 'Projects',
    summary:
      'Upload or replace the project photo (JPG, PNG or WebP, max 5 MB): re-encoded, metadata stripped. 413 / 415 / 422',
    access: 'projects:image',
    multipart: true,
    response: ProjectImageSchema,
    problems: ['PAYLOAD_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE', 'IMAGE_INVALID'],
  },
  {
    method: 'patch',
    path: PATH,
    tag: 'Projects',
    summary: 'Move the focal point of the project photo',
    access: 'projects:image',
    body: ProjectImageFocalSchema,
    response: ProjectImageSchema,
  },
  {
    method: 'delete',
    path: PATH,
    tag: 'Projects',
    summary: 'Remove the project photo',
    access: 'projects:image',
    status: 204,
  },
];
