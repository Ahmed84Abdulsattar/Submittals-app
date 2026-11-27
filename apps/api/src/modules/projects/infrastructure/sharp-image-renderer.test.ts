import 'reflect-metadata';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ProjectImageTooManyPixelsError, ProjectImageUnreadableError } from '../domain';
import { SharpImageRenderer } from './sharp-image-renderer';

const renderer = new SharpImageRenderer();

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 120, b: 40 } } });

/** A JPEG with camera EXIF and a GPS position, and a payload appended after the image (a polyglot). */
async function jpegWithSecrets(): Promise<Uint8Array> {
  const jpeg = await solid(64, 32)
    .withExif({ IFD0: { Copyright: 'secret-owner', Artist: 'site-camera' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '25/1 12/1 0/1' } })
    .jpeg()
    .toBuffer();
  return Buffer.concat([jpeg, Buffer.from('PK\u0003\u0004<script>alert(1)</script>')]);
}

/** A 1x1 PNG whose header claims `width x height` (a decompression bomb needs no real pixels to be refused). */
async function pngClaiming(width: number, height: number): Promise<Uint8Array> {
  const png = Buffer.from(await solid(1, 1).png().toBuffer());
  // IHDR data starts at byte 16 (8 signature + 4 length + 4 type); its CRC covers type + data (bytes 12..29).
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  png.writeUInt32BE(crc32(png.subarray(12, 29)), 29);
  return png;
}

describe('SharpImageRenderer', () => {
  it('re-encodes to WebP renditions within their box, never enlarged', async () => {
    const large = await renderer.render(await solid(4000, 3000).jpeg().toBuffer());
    expect(large.banner).toMatchObject({ width: 1920, height: 1440 });
    expect(large.thumb).toMatchObject({ width: 320, height: 240 });
    expect((await sharp(large.banner.bytes).metadata()).format).toBe('webp');
    const small = await renderer.render(await solid(200, 100).png().toBuffer());
    expect(small.banner).toMatchObject({ width: 200, height: 100 });
    expect(small.thumb).toMatchObject({ width: 200, height: 100 });
  });

  it('drops EXIF / GPS and anything appended to the file', async () => {
    const { banner, thumb } = await renderer.render(await jpegWithSecrets());
    for (const out of [banner, thumb]) {
      const meta = await sharp(out.bytes).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      const text = Buffer.from(out.bytes).toString('latin1');
      expect(text).not.toContain('secret-owner');
      expect(text).not.toContain('<script>');
    }
  });

  it('applies the EXIF orientation before dropping it', async () => {
    const rotated = await solid(80, 40).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect((await renderer.render(rotated)).banner).toMatchObject({ width: 40, height: 80 });
  });

  it('refuses a pixel bomb before decoding it, and bytes it cannot decode', async () => {
    await expect(renderer.render(await pngClaiming(10_000, 10_000))).rejects.toThrow(ProjectImageTooManyPixelsError);
    const png = Buffer.from(await solid(32, 32).png().toBuffer());
    await expect(renderer.render(png.subarray(0, 40))).rejects.toThrow(ProjectImageUnreadableError);
    await expect(renderer.render(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).rejects.toThrow(ProjectImageUnreadableError);
  });
});
