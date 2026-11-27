import { describe, expect, it } from 'vitest';
import { detectImageType, etagMatches, projectImageETag, projectImageKey, projectImageVersionTag } from './project-image';

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

describe('detectImageType', () => {
  it('knows JPEG, PNG and WebP by their magic bytes', () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe('image/jpeg');
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('image/png');
    expect(detectImageType(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBPVP8 ')))).toBe('image/webp');
  });

  it('refuses everything else, whatever the file is called', () => {
    expect(detectImageType(bytes(...ascii('MZ'), 0x90, 0))).toBeNull(); // an .exe renamed .png
    expect(detectImageType(bytes(...ascii('<svg xmlns="http://www.w3.org/2000/svg">')))).toBeNull();
    expect(detectImageType(bytes(...ascii('GIF89a')))).toBeNull();
    expect(detectImageType(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVE')))).toBeNull();
    expect(detectImageType(bytes(0xff, 0xd8))).toBeNull();
    expect(detectImageType(new Uint8Array(0))).toBeNull();
  });
});

describe('projectImageKey / projectImageVersionTag / projectImageETag', () => {
  it('scopes the key to the project and keeps every upload apart', () => {
    expect(projectImageKey('p1', 'u1', 'banner')).toBe('projects/p1/image/u1-banner.webp');
    expect(projectImageKey('p1', 'u1', 'thumb')).toBe('projects/p1/image/u1-thumb.webp');
  });

  it('changes the version tag with the row and its version, the ETag also with the size', () => {
    expect(projectImageVersionTag('i1', 2)).toBe('i1.2');
    expect(projectImageVersionTag('i2', 1)).not.toBe(projectImageVersionTag('i1', 1));
    expect(projectImageETag('i1.2', 'banner')).toBe('"i1.2-banner"');
    expect(projectImageETag('i1.2', 'thumb')).not.toBe(projectImageETag('i1.2', 'banner'));
  });
});

describe('etagMatches', () => {
  const etag = '"i1.2-banner"';

  it('matches the same tag, a weak copy, one of a list and *', () => {
    expect(etagMatches(etag, etag)).toBe(true);
    expect(etagMatches(`W/${etag}`, etag)).toBe(true);
    expect(etagMatches(`"other", ${etag}`, etag)).toBe(true);
    expect(etagMatches('*', etag)).toBe(true);
  });

  it('does not match a missing, blank or older tag', () => {
    expect(etagMatches(undefined, etag)).toBe(false);
    expect(etagMatches('  ', etag)).toBe(false);
    expect(etagMatches('"i1.1-banner"', etag)).toBe(false);
  });
});
