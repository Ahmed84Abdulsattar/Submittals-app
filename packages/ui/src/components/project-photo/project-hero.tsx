import type { ReactNode } from 'react';
import { RingsMark } from '../canvas/rings-mark';
import { cx } from '../../lib/cx';
import { focalPosition, type FocalPoint } from './focal';
import { usePhotoLoad } from './use-photo-load';

export interface HeroPhotoProps {
  /** The project's photo (served to signed-in users only), or null: brand slate with the rings. */
  photoUrl: string | null;
  /** Where the crop stays, in percent of the photo (default its centre). */
  focal?: FocalPoint | undefined;
}

/**
 * The picture of a hero: the brand surface with the rings and, on top once it has loaded, the photo cover-cropped at
 * its focal point; then the scrim. A photo that fails leaves the brand surface. Decorative (`alt=""`): the caption
 * names the project.
 */
export function HeroPhoto({ photoUrl, focal }: HeroPhotoProps) {
  const { ref, state, onLoad, onError } = usePhotoLoad(photoUrl);
  const show = Boolean(photoUrl) && state !== 'failed';
  return (
    <>
      <span aria-hidden="true" className="ui-photo-hero-fallback">
        <RingsMark size={240} rings={9} />
      </span>
      {show && photoUrl && (
        <img
          ref={ref}
          src={photoUrl}
          alt=""
          decoding="async"
          draggable={false}
          className="ui-photo-img"
          style={{ objectPosition: focalPosition(focal) }}
          data-loaded={state === 'loaded' ? '' : undefined}
          onLoad={onLoad}
          onError={onError}
        />
      )}
      <span aria-hidden="true" className="ui-photo-hero-scrim" />
    </>
  );
}

/** Code and name on the caption plate (plain text: the page's heading is the title block under the hero). */
export function HeroCaption({ code, name, children }: { code: string; name: string; children?: ReactNode }) {
  return (
    <>
      {/* The spaces separate the parts in the accessible name; the flex caption does not draw them. */}
      <span className="ui-photo-hero-code">{code}</span>{' '}
      <span className="ui-photo-hero-name">{name}</span>
      {children && ' '}
      {children}
    </>
  );
}

export interface ProjectHeroProps extends HeroPhotoProps {
  /** Project Code (cell C4), e.g. "i128". */
  code: string;
  name: string;
  /**
   * The code and name on a plate over the photo (default true). Pass false where the title block right under the
   * hero already shows them (the project dashboard): the hero is then the picture alone, hidden from assistive tech.
   */
  caption?: boolean;
  className?: string;
}

/**
 * The photo banner at the top of a project's dashboard (product owner, 22 Dec 2026): the project's photo across the
 * page, about 200 to 240 px on phones and 340 to 480 px with the window from 640 px, with the code and the name on a
 * slate plate so they read on any photo (or no plate at all, `caption={false}`). Without a photo: brand slate with the
 * rings. It has no heading and no link.
 */
export function ProjectHero({ code, name, photoUrl, focal, caption = true, className }: ProjectHeroProps) {
  return (
    <div className={cx('ui-photo-hero ui-on-dark', className)} data-hero={code} aria-hidden={caption ? undefined : true}>
      <div className="ui-photo-hero-slide">
        <HeroPhoto photoUrl={photoUrl} focal={focal} />
        {caption && (
          <p className="ui-photo-hero-caption">
            <HeroCaption code={code} name={name} />
          </p>
        )}
      </div>
    </div>
  );
}

/** The hero's place while the projects load: the same height, the brand surface, no text. */
export function ProjectHeroSkeleton({ className }: { className?: string }) {
  return (
    <div className={cx('ui-photo-hero ui-on-dark', className)} data-hero-loading="" aria-busy="true">
      <div className="ui-photo-hero-slide">
        <HeroPhoto photoUrl={null} />
      </div>
    </div>
  );
}
