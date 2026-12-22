import type { CSSProperties } from 'react';
import { RingsMark } from '../canvas/rings-mark';
import { cx } from '../../lib/cx';
import { focalPosition, type FocalPoint } from './focal';
import { usePhotoLoad } from './use-photo-load';

export type ProjectThumbSize = 'sm' | 'md' | 'lg';

export interface ProjectThumbProps {
  photoUrl: string | null;
  focal?: FocalPoint;
  /** Project Code, shown on the fallback tile ("i128"). */
  code: string;
  /** 28 (tables, palette), 36 (switcher, default) or 48 px. */
  size?: ProjectThumbSize;
  /**
   * Accessible name ("Tower Residences photo"). Omit it when the project name is next to the thumbnail (tables,
   * switcher, palette): the thumbnail is then decorative and hidden from assistive tech.
   */
  label?: string;
  className?: string;
}

/**
 * D43 project thumbnail: an 8 px rounded square with the photo cover-cropped at the focal point, or the deep-ocean
 * tile with the brand rings and the code. The photo fades in when loaded (no spinner); a broken photo keeps the tile.
 * The stylesheet sizes the code from its length (--thumb-chars), so it fits the square at 28, 36 and 48 px.
 */
export function ProjectThumb({
  photoUrl,
  focal,
  code,
  size = 'md',
  label,
  className,
}: ProjectThumbProps) {
  const { ref, state, onLoad, onError } = usePhotoLoad(photoUrl);
  const showPhoto = Boolean(photoUrl) && state !== 'failed';
  return (
    <span
      className={cx('ui-thumb', className)}
      data-size={size}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <RingsMark size={48} rings={5} />
      <span className="ui-thumb__code" style={{ '--thumb-chars': Math.max(code.length, 1) } as CSSProperties}>
        {code}
      </span>
      {showPhoto && photoUrl && (
        <img
          ref={ref}
          src={photoUrl}
          alt=""
          decoding="async"
          loading="lazy"
          draggable={false}
          className="ui-photo-img"
          style={{ objectPosition: focalPosition(focal) }}
          data-loaded={state === 'loaded' ? '' : undefined}
          onLoad={onLoad}
          onError={onError}
        />
      )}
    </span>
  );
}
