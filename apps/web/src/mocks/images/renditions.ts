import { PROJECT_IMAGE_MAX_SIDE, type ProjectImageSize } from '@innovo/contracts';

/**
 * The two stored renditions of a project photo (D43). In the browser the mock re-encodes like the server does: decode,
 * scale down (never up, aspect kept), encode a new WebP (metadata is not carried over). Where there is no canvas
 * (Node / jsdom tests) the checked upload bytes are kept as they are, with the size read from the header.
 */

export interface Rendition {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly width: number;
  readonly height: number;
}

export type Renditions = Readonly<Record<ProjectImageSize, Rendition>>;

/** True in a browser: decode and re-encode with a canvas. */
export const canvasAvailable = (): boolean =>
  typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function';

const QUALITY: Readonly<Record<ProjectImageSize, number>> = { banner: 0.8, thumb: 0.75 };

async function draw(bitmap: ImageBitmap, size: ProjectImageSize): Promise<Rendition | null> {
  const scale = Math.min(1, PROJECT_IMAGE_MAX_SIDE[size] / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (context === null) return null;
  context.drawImage(bitmap, 0, 0, width, height);
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: QUALITY[size] });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, contentType: blob.type === '' ? 'image/png' : blob.type, width, height };
}

/** `type`, `width` and `height` are what the header said (sniff.ts). Null: the decoder refused the bytes (422). */
export async function renderRenditions(
  bytes: Uint8Array,
  source: { readonly type: string; readonly width: number; readonly height: number },
): Promise<Renditions | null> {
  if (!canvasAvailable()) {
    const same: Rendition = {
      bytes,
      contentType: source.type,
      width: source.width,
      height: source.height,
    };
    return { banner: same, thumb: same };
  }
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: source.type });
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (bitmap === null) return null;
  try {
    const [banner, thumb] = [await draw(bitmap, 'banner'), await draw(bitmap, 'thumb')];
    return banner === null || thumb === null ? null : { banner, thumb };
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}
