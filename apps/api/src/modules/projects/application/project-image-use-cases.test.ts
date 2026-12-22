import 'reflect-metadata';
import { MAX_PROJECT_IMAGE_BYTES } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { ImmediateUnitOfWork, RecordingAuditTrail } from '../../../platform/persistence/testing';
import { FixedClock } from '../../../platform/clock';
import {
  ProjectImageFileMissingError,
  ProjectImageNotFoundError,
  ProjectImageTooLargeError,
  ProjectImageTypeNotAllowedError,
  ProjectImageUnreadableError,
  ProjectNotFoundError,
} from '../domain';
import { GetProjectImage } from './get-project-image';
import type { ImageRenderer, NewProjectImage, ProjectImageRepository, StoredProjectImage } from './project-image-ports';
import { RemoveProjectImage, SetProjectImage, SetProjectImageFocus } from './project-image-use-cases';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const AT = new Date('2026-11-23T09:00:00Z');

/** In-memory photo table + storage + audit, with the database's version rule (a new key = version + 1). */
function world(options: { projectExists?: boolean; failSave?: boolean; renderer?: ImageRenderer } = {}) {
  const stored = new Map<string, Uint8Array>();
  const trail = new RecordingAuditTrail();
  const audit = trail.entries;
  let row: StoredProjectImage | null = null;
  const toRow = (image: NewProjectImage, previous: StoredProjectImage | null): StoredProjectImage => ({
    id: previous?.id ?? 'img-1',
    projectId: image.projectId,
    bannerKey: image.keys.banner,
    thumbnailKey: image.keys.thumb,
    bannerWidth: image.renditions.banner.width,
    bannerHeight: image.renditions.banner.height,
    thumbnailWidth: image.renditions.thumb.width,
    thumbnailHeight: image.renditions.thumb.height,
    focalX: 0.5,
    focalY: 0.35,
    version: previous === null ? 1 : previous.version + 1,
    uploadedAt: image.at,
    updatedAt: image.at,
  });
  const images: ProjectImageRepository = {
    find: async () => row,
    save: async (image) => {
      if (options.projectExists === false) return null;
      if (options.failSave === true) throw new TypeError('database down');
      const previous = row;
      row = toRow(image, previous);
      return { image: row, previous };
    },
    setFocalPoint: async (_id, focalX, focalY) => (row === null ? null : (row = { ...row, focalX, focalY })),
    remove: async () => {
      const was = row;
      row = null;
      return was;
    },
    findMany: async () => new Map(row === null ? [] : [[PROJECT, row]]),
  };
  const bytes = {
    put: async (key: string, value: Uint8Array) => void stored.set(key, value),
    get: async (key: string) => stored.get(key) ?? null,
    removeQuietly: async (keys: readonly string[]) => keys.forEach((k) => stored.delete(k)),
  };
  const rendition = (width: number, fill: number) => ({ bytes: new Uint8Array(10).fill(fill), width, height: width / 2 });
  const renderer: ImageRenderer = options.renderer ?? { render: async () => ({ banner: rendition(1920, 1), thumb: rendition(320, 2) }) };
  const unitOfWork = new ImmediateUnitOfWork();
  const clock = new FixedClock(AT);
  return {
    stored,
    audit,
    row: () => row,
    set: new SetProjectImage(images, bytes, renderer, trail, unitOfWork, clock),
    focus: new SetProjectImageFocus(images),
    remove: new RemoveProjectImage(images, bytes, trail, unitOfWork, clock),
    get: new GetProjectImage(images, bytes),
  };
}

const upload = (bytes: Uint8Array | undefined) => ({ projectId: PROJECT, actorId: 'admin', bytes });

describe('SetProjectImage', () => {
  it('stores both renditions under project keys, audits project.image.set and returns versioned urls', async () => {
    const w = world();
    const image = await w.set.execute(upload(PNG));
    expect([...w.stored.keys()].every((k) => k.startsWith(`projects/${PROJECT}/image/`))).toBe(true);
    expect(w.stored.size).toBe(2);
    expect(image).toEqual({
      url: `/api/projects/${PROJECT}/image?size=banner&v=img-1.1`,
      thumbUrl: `/api/projects/${PROJECT}/image?size=thumb&v=img-1.1`,
      focalX: 0.5,
      focalY: 0.35,
      width: 1920,
      height: 960,
      updatedAt: AT.toISOString(),
    });
    expect(w.audit).toMatchObject([{ action: 'project.image.set', projectId: PROJECT, actorId: 'admin', after: { replaced: false, sourceType: 'image/png' } }]);
  });

  it('replaces: new keys, a new version, the old bytes removed after the commit', async () => {
    const w = world();
    await w.set.execute(upload(PNG));
    const oldKeys = [...w.stored.keys()];
    const image = await w.set.execute(upload(PNG));
    expect(image.url).toContain('v=img-1.2');
    expect(w.stored.size).toBe(2);
    expect(oldKeys.some((k) => w.stored.has(k))).toBe(false);
    expect(w.audit[1]).toMatchObject({ action: 'project.image.set', after: { replaced: true } });
  });

  it('refuses a missing file, a file above 5 MB and bytes that are not JPEG / PNG / WebP', async () => {
    const w = world();
    await expect(w.set.execute(upload(undefined))).rejects.toThrow(ProjectImageFileMissingError);
    const huge = new Uint8Array(MAX_PROJECT_IMAGE_BYTES + 1);
    huge.set(PNG);
    await expect(w.set.execute(upload(huge))).rejects.toThrow(ProjectImageTooLargeError);
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await expect(w.set.execute(upload(svg))).rejects.toThrow(ProjectImageTypeNotAllowedError);
    await expect(w.set.execute(upload(Uint8Array.from([0x4d, 0x5a, 0x90, 0])))).rejects.toThrow(ProjectImageTypeNotAllowedError);
    expect(w.stored.size).toBe(0);
    expect(w.audit).toEqual([]);
  });

  it('passes on a decoder refusal and stores nothing', async () => {
    const w = world({ renderer: { render: async () => Promise.reject(new ProjectImageUnreadableError()) } });
    await expect(w.set.execute(upload(PNG))).rejects.toThrow(ProjectImageUnreadableError);
    expect(w.stored.size).toBe(0);
  });

  it('removes the new bytes again when the row cannot be written or the project is gone', async () => {
    const failing = world({ failSave: true });
    await expect(failing.set.execute(upload(PNG))).rejects.toThrow('database down');
    expect(failing.stored.size).toBe(0);
    const gone = world({ projectExists: false });
    await expect(gone.set.execute(upload(PNG))).rejects.toThrow(ProjectNotFoundError);
    expect(gone.stored.size).toBe(0);
    expect(gone.audit).toEqual([]);
  });
});

describe('SetProjectImageFocus / RemoveProjectImage', () => {
  it('moves the focal point without a new version', async () => {
    const w = world();
    await w.set.execute(upload(PNG));
    const image = await w.focus.execute(PROJECT, { focalX: 0.2, focalY: 0.8 });
    expect(image).toMatchObject({ focalX: 0.2, focalY: 0.8 });
    expect(image.url).toContain('v=img-1.1');
  });

  it('removes the row, audits project.image.removed, then the bytes', async () => {
    const w = world();
    await w.set.execute(upload(PNG));
    await w.remove.execute(PROJECT, 'admin');
    expect(w.row()).toBeNull();
    expect(w.stored.size).toBe(0);
    expect(w.audit.map((e) => e.action)).toEqual(['project.image.set', 'project.image.removed']);
  });

  it('answers 404 without a photo', async () => {
    const w = world();
    await expect(w.focus.execute(PROJECT, { focalX: 0, focalY: 0 })).rejects.toThrow(ProjectImageNotFoundError);
    await expect(w.remove.execute(PROJECT, 'admin')).rejects.toThrow(ProjectImageNotFoundError);
    expect(w.audit).toEqual([]);
  });
});

describe('GetProjectImage', () => {
  it('serves a rendition with a strong ETag; immutable only for the current version', async () => {
    const w = world();
    await w.set.execute(upload(PNG));
    const current = await w.get.execute(PROJECT, { size: 'thumb', v: 'img-1.1', ifNoneMatch: undefined });
    expect(current).toMatchObject({ kind: 'image', contentType: 'image/webp', etag: '"img-1.1-thumb"' });
    expect(current.cacheControl).toBe('private, max-age=31536000, immutable');
    if (current.kind !== 'image') throw new TypeError(`expected an image, got ${current.kind}`);
    expect([...current.bytes]).toEqual(new Array(10).fill(2));
    const stale = await w.get.execute(PROJECT, { size: 'banner', v: 'img-0.9', ifNoneMatch: undefined });
    expect(stale.cacheControl).toBe('private, no-cache');
  });

  it('answers not-modified for the current ETag, and 404 without a photo', async () => {
    const w = world();
    await expect(w.get.execute(PROJECT, { size: 'banner', ifNoneMatch: undefined })).rejects.toThrow(ProjectImageNotFoundError);
    await w.set.execute(upload(PNG));
    const reply = await w.get.execute(PROJECT, { size: 'banner', ifNoneMatch: '"img-1.1-banner"' });
    expect(reply.kind).toBe('not-modified');
  });
});
