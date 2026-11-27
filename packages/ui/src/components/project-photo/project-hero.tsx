import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { useOncePerSession } from '../../lib/use-once-per-session';
import type { FocalPoint } from './focal';
import { PhotoLayer } from './photo-layer';
import { PhotoOverlay } from './photo-overlay';

export interface ProjectHeroProps {
  /** The project's photo (served to signed-in users only), or null: deep ocean with the brand rings. */
  photoUrl: string | null;
  /** Where the crop centres, percent of the image (default the centre). */
  focal?: FocalPoint;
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
  /** Turn off the first-view Ken Burns settle (the settings preview, tests). */
  kenBurns?: boolean;
  /** Mark code and title for View Transition morphs (default true; false in previews). */
  sharedNames?: boolean;
  className?: string;
}

/**
 * D43 photo banner of the project dashboard (Option A colours): 340 px from 1024, 300 from 640, 240 at 360; the photo
 * is cover-cropped at the focal point under a bottom-heavy deep-ocean fade, content at the bottom start (AA on any
 * photo: the fade is at least 88 % deep ocean under the content). The photo fades in when loaded; on the first view of
 * a session it also settles from 1.04 to 1. Reduced motion: a short fade only. No spinner.
 */
export function ProjectHero({
  photoUrl,
  focal,
  code,
  monthLabel,
  title,
  accentLine,
  subtitle,
  facts,
  actions,
  eyebrow = 'Project',
  headingLevel = 1,
  kenBurns = true,
  sharedNames = true,
  className,
}: ProjectHeroProps) {
  const firstView = useOncePerSession(`innovo.hero-photo.${code}`, kenBurns && Boolean(photoUrl));
  return (
    <header
      className={cx('ui-photo-banner ui-on-dark', className)}
      data-photo={photoUrl ? '' : undefined}
    >
      <PhotoLayer url={photoUrl} focal={focal} kenBurns={firstView} />
      <div aria-hidden="true" className="ui-photo-fade" />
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
