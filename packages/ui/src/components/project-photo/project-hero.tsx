import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { PhotoLayer } from './photo-layer';
import { PhotoOverlay } from './photo-overlay';

export interface ProjectHeroProps {
  /** The project's photo (served to signed-in users only), or null: deep ocean with the brand rings. */
  photoUrl: string | null;
  /** Project Code (cell C4), e.g. "i128": shown in the glass pill as "PROJECT i128". */
  code: string;
  /** Accent pill, e.g. "November 2026". */
  monthLabel?: string;
  /** The project name (the page heading). */
  title: string;
  /** Second heading line in aqua, e.g. "2 Towers + Podium". */
  accentLine?: string;
  /** Client and log, e.g. "Meridian Developments · Shop Drawings register" (may hold `<strong>` emphasis). */
  subtitle?: ReactNode;
  /**
   * The facts the page is judged by, as one line under the subtitle inside the banner (`PhotoFacts`), so the page has
   * no separate fact strip (audit D54).
   */
  facts?: ReactNode;
  /** Buttons at the top end (dark-surface styles apply). */
  actions?: ReactNode;
  /** The pill's overline word (default "Project"). */
  eyebrow?: string;
  /** h1 on the project dashboard (default); 2 when the banner is not the page heading. */
  headingLevel?: 1 | 2;
  /** Mark code and title for View Transition morphs (default true; false in previews). */
  sharedNames?: boolean;
  className?: string;
}

/**
 * The photo banner of the project dashboard (D43; product owner, 16 Dec 2026): the text on the deep-ocean brand surface
 * and, beside it (on phones above it), the project's whole photo in its own colours, never cropped, zoomed or darkened.
 * 340 to 480 px with the height of the window. Without a photo the brand surface with the rings fills the banner. The
 * photo fades in when loaded. No spinner.
 */
export function ProjectHero({
  photoUrl,
  code,
  monthLabel,
  title,
  accentLine,
  subtitle,
  facts,
  actions,
  eyebrow = 'Project',
  headingLevel = 1,
  sharedNames = true,
  className,
}: ProjectHeroProps) {
  return (
    <header
      className={cx('ui-photo-banner ui-on-dark', className)}
      data-photo={photoUrl ? '' : undefined}
    >
      <PhotoLayer url={photoUrl} />
      {actions && <div className="ui-photo-actions">{actions}</div>}
      <PhotoOverlay
        eyebrow={eyebrow}
        code={code}
        monthLabel={monthLabel}
        title={title}
        accentLine={accentLine}
        subtitle={subtitle}
        headingLevel={headingLevel}
        sharedNames={sharedNames}
      >
        {facts}
      </PhotoOverlay>
    </header>
  );
}
