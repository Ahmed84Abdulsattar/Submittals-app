import { describe, expect, it } from 'vitest';
import {
  ProjectImageFocalSchema,
  ProjectImageQuerySchema,
  ProjectImageSchema,
  projectImagePath,
} from './project-image';
import { ROLE_PERMISSIONS } from './reference';

describe('project photo contracts (D43)', () => {
  it('builds same-origin rendition paths with the version query', () => {
    expect(projectImagePath('p 1', 'thumb', 3)).toBe('/api/projects/p%201/image?size=thumb&v=3');
  });

  it('accepts focal points inside the image only, and nothing else', () => {
    expect(ProjectImageFocalSchema.safeParse({ focalX: 0, focalY: 1 }).success).toBe(true);
    expect(ProjectImageFocalSchema.safeParse({ focalX: 1.2, focalY: 0.5 }).success).toBe(false);
    expect(ProjectImageFocalSchema.safeParse({ focalX: 0.5 }).success).toBe(false);
    expect(ProjectImageFocalSchema.safeParse({ focalX: 0.5, focalY: 0.5, x: 1 }).success).toBe(
      false,
    );
  });

  it('defaults the size to the banner and refuses unknown sizes', () => {
    expect(ProjectImageQuerySchema.parse({})).toEqual({ size: 'banner' });
    expect(ProjectImageQuerySchema.safeParse({ size: 'huge' }).success).toBe(false);
  });

  it('describes a photo with its two urls and the banner size', () => {
    const image = {
      url: projectImagePath('p1', 'banner', 1),
      thumbUrl: projectImagePath('p1', 'thumb', 1),
      focalX: 0.5,
      focalY: 0.35,
      width: 1920,
      height: 1080,
      updatedAt: '2026-11-23T09:00:00.000Z',
    };
    expect(ProjectImageSchema.parse(image)).toEqual(image);
    expect(ProjectImageSchema.safeParse({ ...image, width: 0 }).success).toBe(false);
  });

  it('lets admins only change the photo', () => {
    expect(ROLE_PERMISSIONS.ADMIN).toContain('projects:image');
    for (const role of ['TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER'] as const)
      expect(ROLE_PERMISSIONS[role]).not.toContain('projects:image');
  });
});
