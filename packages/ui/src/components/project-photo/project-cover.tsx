import type { ReactNode } from 'react';
import { RingsMark } from '../canvas/rings-mark';
import { cx } from '../../lib/cx';
import { focalPosition, type FocalPoint } from './focal';
import { usePhotoLoad } from './use-photo-load';

export interface ProjectCoverProps {
  /** The banner rendition (a card is wider than the 320 px thumb), or null: the brand-ring tile with the code. */
  photoUrl: string | null;
  focal?: FocalPoint;
  /** Project Code, large on the ring tile ("i128"). */
  code: string;
  /** Accessible name ("Tower Residences photo"); omit it when the name is next to the cover (it is then decorative). */
  label?: string;
  /** Chips over the cover (top start), e.g. the project status. They sit above a card's stretched link. */
  children?: ReactNode;
  className?: string;
}

/**
 * D47 project card cover: a 16:9 frame with the photo cover-cropped at the focal point, or the deep-ocean tile with the
 * brand rings and the code. The photo fades in when loaded and is lazy (no spinner); a broken photo keeps the tile.
 * Dark in both themes, like the banner.
 */
export function ProjectCover({ photoUrl, focal, code, label, children, className }: ProjectCoverProps) {
  const { ref, state, onLoad, onError } = usePhotoLoad(photoUrl);
  const showPhoto = Boolean(photoUrl) && state !== 'failed';
  return (
    <div
      className={cx('ui-project-cover ui-on-dark', className)}
      data-photo={showPhoto ? '' : undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      <div aria-hidden="true" className="ui-project-cover__tile">
        <RingsMark size={240} rings={9} />
        <span className="ui-project-cover__code">{code}</span>
      </div>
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
      {children && <div className="ui-project-cover__chips">{children}</div>}
    </div>
  );
}
