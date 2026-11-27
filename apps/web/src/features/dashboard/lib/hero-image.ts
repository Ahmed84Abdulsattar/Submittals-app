import type { FocalPoint } from '@innovo/ui';
import type { ProjectImage } from '@innovo/contracts';

/** What the photo banner and the mosaic tiles draw: the re-encoded rendition and its focal point. */
export interface HeroImage {
  photoUrl: string | null;
  focal?: FocalPoint;
}

/**
 * The project's photo for a banner or a tile; `photoUrl: null` draws the brand-ring placeholder (no photo). The API keeps
 * the focal point as fractions 0..1, the banner takes percent (CSS object-position), so it is only rescaled here.
 */
export function heroImage(image: ProjectImage | null | undefined, rendition: 'banner' | 'thumb' = 'banner'): HeroImage {
  if (!image) return { photoUrl: null };
  const photoUrl = rendition === 'banner' ? image.url : image.thumbUrl;
  return { photoUrl, focal: { x: image.focalX * 100, y: image.focalY * 100 } };
}
