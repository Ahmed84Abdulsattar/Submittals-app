import type { CSSProperties, ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { useElementWidth } from '../../lib/use-element-width';
import type { FocalPoint } from './focal';
import { ProjectCover } from './project-cover';
import { ProjectHero } from './project-hero';

/** The card of the Projects page: the one larger picture that is cropped, around the focal point. */
export function CardPreview({ url, focal, code }: { url: string; focal: FocalPoint; code: string }) {
  return (
    <figure className="m-0">
      <div className="ui-photo-frame" aria-hidden="true">
        <ProjectCover photoUrl={url} focal={focal} code={code} />
      </div>
      <figcaption className="mt-1.5 text-xs text-fg-muted">Projects page</figcaption>
    </figure>
  );
}

/** The banner at its real size on a desktop dashboard. */
export const BANNER_SIZE = { width: 1120, height: 340 } as const;

export interface BannerPreviewProps {
  url: string;
  code: string;
  title: string;
  monthLabel?: string;
  subtitle?: string;
  /** Replaces the default caption ("Dashboard banner"). */
  caption?: string;
  /**
   * An action on the caption's row, at its inline end (e.g. "Change photo" on Project settings), so caption and
   * action read as one line instead of two stacked blocks. It wraps under the caption on a narrow card.
   */
  captionAction?: ReactNode;
  className?: string;
}

/**
 * The actual ProjectHero at its real size (1120 x 340), scaled down to the width it has: what you see is what the
 * dashboard will show. Decorative copy: hidden from assistive tech.
 */
export function BannerPreview({ url, caption = 'Dashboard banner', captionAction, className, ...copy }: BannerPreviewProps) {
  const size = BANNER_SIZE;
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const scale = width > 0 ? width / size.width : 1;
  const frame = { aspectRatio: `${size.width} / ${size.height}` } as CSSProperties;
  const inner = {
    inlineSize: size.width,
    blockSize: size.height,
    transform: `scale(${scale})`,
  } as CSSProperties;
  return (
    <figure className={className}>
      <div ref={ref} className="ui-photo-frame" style={frame} aria-hidden="true">
        <div className="ui-photo-scaled" style={inner}>
          <ProjectHero
            {...copy}
            photoUrl={url}
            headingLevel={2}
            sharedNames={false}
            className="ui-photo-preview-hero"
          />
        </div>
      </div>
      <figcaption
        className={cx(
          'mt-1.5 text-xs text-fg-muted',
          captionAction != null && 'ui-photo-caption-row flex flex-wrap items-center justify-between gap-x-3 gap-y-2',
        )}
      >
        <span className="min-w-0">{caption}</span>
        {captionAction != null && <span className="flex shrink-0 items-center gap-2">{captionAction}</span>}
      </figcaption>
    </figure>
  );
}
