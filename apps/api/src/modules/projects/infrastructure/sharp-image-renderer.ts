import { MAX_PROJECT_IMAGE_PIXELS, PROJECT_IMAGE_MAX_SIDE } from '@innovo/contracts';
import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import type { ImageRenderer, ImageRendition, ProjectImageRenditions } from '../application/project-image-ports';
import {
  ProjectImageTooManyPixelsError,
  ProjectImageUnreadableError,
  type ProjectImageSize,
} from '../domain';
import { SerialQueue } from './serial-queue';

/** No decoded-image cache in a long-running API process: each upload is decoded once and thrown away. */
sharp.cache(false);

const WEBP_QUALITY = { banner: 80, thumb: 75 } as const;

/** Decoder options for an untrusted upload: pixel cap, first frame only, stop on a decode error. */
const inputOptions = {
  limitInputPixels: MAX_PROJECT_IMAGE_PIXELS,
  sequentialRead: true,
  animated: false,
  failOn: 'error',
} as const;

/**
 * Re-encodes an upload with libvips (sharp, prebuilt binaries, no network). The output is a NEW WebP made from the
 * decoded pixels: EXIF / GPS / XMP / ICC text and any trailing or polyglot payload are not carried over (sharp keeps no
 * metadata unless asked). Orientation is applied first so the stripped EXIF orientation does not turn the photo.
 */
@Injectable()
export class SharpImageRenderer implements ImageRenderer {
  /** One upload decoded at a time, one rendition after the other: a 50 MP decode is ~200 MB, never several at once. */
  private readonly queue = new SerialQueue();

  render(bytes: Uint8Array): Promise<ProjectImageRenditions> {
    return this.queue.run(async () => {
      await this.assertDecodable(bytes);
      const banner = await this.rendition(bytes, 'banner');
      const thumb = await this.rendition(bytes, 'thumb');
      return { banner, thumb };
    });
  }

  /** Reads the header only: refuses a pixel bomb before anything is decoded. */
  private async assertDecodable(bytes: Uint8Array): Promise<void> {
    const meta = await sharp(bytes, { ...inputOptions, limitInputPixels: false })
      .metadata()
      .catch(() => {
        throw new ProjectImageUnreadableError();
      });
    const { width, height } = meta;
    if (width === undefined || height === undefined || width < 1 || height < 1) throw new ProjectImageUnreadableError();
    if (width * height > MAX_PROJECT_IMAGE_PIXELS)
      throw new ProjectImageTooManyPixelsError(MAX_PROJECT_IMAGE_PIXELS);
  }

  private async rendition(bytes: Uint8Array, size: ProjectImageSize): Promise<ImageRendition> {
    const side = PROJECT_IMAGE_MAX_SIDE[size];
    try {
      const { data, info } = await sharp(bytes, inputOptions)
        .autoOrient()
        .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY[size], effort: 4 })
        .toBuffer({ resolveWithObject: true });
      return { bytes: new Uint8Array(data), width: info.width, height: info.height };
    } catch {
      throw new ProjectImageUnreadableError();
    }
  }
}
