// @vitest-environment node
import 'fake-indexeddb/auto';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpApiClient } from '@/shared/api/http-api-client';
import { createHandlers } from './handlers';
import { placeholderPhoto } from './images/placeholder';
import { sniffImage } from './images/sniff';
import { createIndexedDbStore } from './store';

/** The mock's project photo (D43): header sniffing, generated demo photos and the caching rules of GET. */
const BASE_URL = 'http://localhost:3000/api';
const now = () => new Date('2026-10-19T09:00:00.000Z');
const server = setupServer(
  ...createHandlers({ store: createIndexedDbStore('test-project-image'), now }),
);
const admin = new HttpApiClient(BASE_URL, undefined, { 'x-mock-user': 'u-admin' });

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const bytes = (...values: number[]) => new Uint8Array(values);

describe('image header sniffing', () => {
  it('reads type and size of PNG, JPEG and the three WebP flavours', async () => {
    const png = await placeholderPhoto(16, 9, 1);
    expect(png && sniffImage(png)).toEqual({
      kind: 'image',
      type: 'image/png',
      width: 16,
      height: 9,
    });
    const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 3);
    expect(sniffImage(jpeg)).toMatchObject({ type: 'image/jpeg', width: 40, height: 30 });
    const riff = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
    const vp8x = bytes(
      ...riff,
      ...[0x56, 0x50, 0x38, 0x58],
      ...Array<number>(8).fill(0),
      99,
      0,
      0,
      49,
      0,
      0,
    );
    expect(sniffImage(vp8x)).toMatchObject({ type: 'image/webp', width: 100, height: 50 });
    const lossy = bytes(
      ...riff,
      0x56,
      0x50,
      0x38,
      0x20,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0x9d,
      0x01,
      0x2a,
      64,
      0,
      32,
      0,
    );
    expect(sniffImage(lossy)).toMatchObject({ type: 'image/webp', width: 64, height: 32 });
    // 0x2f, then width-1 = 9 and height-1 = 4 packed in 14-bit fields.
    const bits = 9 | (4 << 14);
    const lossless = bytes(
      ...riff,
      0x56,
      0x50,
      0x38,
      0x4c,
      0,
      0,
      0,
      0,
      0x2f,
      bits & 255,
      (bits >> 8) & 255,
      (bits >> 16) & 255,
      0,
      0,
      0,
      0,
      0,
      0,
    );
    expect(sniffImage(lossless)).toMatchObject({ type: 'image/webp', width: 10, height: 5 });
  });

  it('tells a foreign type from a broken allowed one', () => {
    expect(sniffImage(new TextEncoder().encode('GIF89a...'))).toEqual({ kind: 'not-allowed' });
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2))).toEqual({
      kind: 'unreadable',
    });
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xd9))).toEqual({ kind: 'unreadable' });
  });
});

describe('demo photos and GET caching', () => {
  it('seeds generated photos for three demo projects and leaves Palm Court without one', async () => {
    const projects = (await admin.listProjects()).items;
    const withPhoto = projects.filter((p) => p.image !== null).map((p) => p.code);
    expect(withPhoto.sort()).toEqual(['i125', 'i128', 'i150']);
    expect(projects.find((p) => p.code === 'i121')?.image).toBeNull();
  });

  it('answers the bytes inline with nosniff, an ETag, 304 and immutable caching for the current version', async () => {
    const project = (await admin.listProjects()).items.find((p) => p.code === 'i128');
    const url = `http://localhost:3000${project?.image?.url ?? ''}`;
    const headers = { 'x-mock-user': 'u-admin' };
    const first = await fetch(url, { headers });
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('image/png');
    expect(first.headers.get('x-content-type-options')).toBe('nosniff');
    expect(first.headers.get('content-disposition')).toBe('inline');
    expect(first.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    const etag = first.headers.get('etag') ?? '';
    expect(etag).toMatch(/^".+"$/);
    const again = await fetch(url, { headers: { ...headers, 'if-none-match': etag } });
    expect(again.status).toBe(304);
    const stale = await fetch(url.replace(/v=\d+/, 'v=0'), { headers });
    expect(stale.headers.get('cache-control')).toBe('private, no-cache');
  });
});
