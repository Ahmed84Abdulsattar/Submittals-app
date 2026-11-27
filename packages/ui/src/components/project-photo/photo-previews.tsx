import type { CSSProperties, ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { useElementWidth } from '../../lib/use-element-width';
import type { FocalPoint } from './focal';
import { ProjectHero } from './project-hero';

/** The two real crops the focal point is judged on: a desktop dashboard banner and a 360 px phone. */
export const BANNER_CROPS = {
  desktop: { width: 1120, height: 340 },
  phone: { width: 360, height: 240 },
} as const;

export interface CropPreviewProps {
  crop: keyof typeof BANNER_CROPS;
  url: string;
  focal: FocalPoint;
  code: string;
  title: string;
  monthLabel?: string;
  subtitle?: string;
  /** Replaces the default caption ("Dashboard banner" / "Phone, 360 px"). */
  caption?: string;
  /**
   * An action on the caption's row, at its inline end (e.g. "Change photo" on Project settings), so caption and
   * action read as one line instead of two stacked blocks. It wraps under the caption on a narrow card.
   */
  captionAction?: ReactNode;
  className?: string;
}

/**
 * The actual ProjectHero at its real size (1120 x 340 or 360 x 240), scaled down to the width it has: what you see is
 * exactly the crop, fade and text placement the dashboard will show. Decorative copy: hidden from assistive tech.
 */
export function CropPreview({ crop, url, caption, captionAction, className, ...copy }: CropPreviewProps) {
  const size = BANNER_CROPS[crop];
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
            kenBurns={false}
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
        <span className="min-w-0">{caption ?? (crop === 'desktop' ? 'Dashboard banner' : 'Phone, 360 px')}</span>
        {captionAction != null && <span className="flex shrink-0 items-center gap-2">{captionAction}</span>}
      </figcaption>
    </figure>
  );
}
