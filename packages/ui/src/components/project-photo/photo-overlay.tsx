import type { ReactNode } from 'react';

export interface PhotoOverlayProps {
  /** Glass pill: the overline word ("Project", "All projects"), uppercase. */
  eyebrow: string;
  /** Project code shown in the glass pill after the eyebrow ("i128"); kept in its own case. */
  code?: string;
  /** Accent pill ("November 2026"). */
  monthLabel?: string;
  title: string;
  /** Second title line in aqua. */
  accentLine?: string;
  /** One line of context; may hold emphasis (`<strong>` renders in the full photo white, 500). Clamped to 2 lines. */
  subtitle?: ReactNode;
  headingLevel?: 1 | 2;
  /** Mark the code and title for View Transition morphs (default true; off in previews, one per page). */
  sharedNames?: boolean;
  /** Content after the subtitle (the mosaic has none; the settings preview passes nothing either). */
  children?: ReactNode;
}

/** Bottom-start content of a photo banner: eyebrow row of pills, the title (white + aqua line), a muted subtitle. */
export function PhotoOverlay({
  eyebrow,
  code,
  monthLabel,
  title,
  accentLine,
  subtitle,
  headingLevel = 1,
  sharedNames = true,
  children,
}: PhotoOverlayProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  const shared = (name: string) => (sharedNames ? name : undefined);
  return (
    <div className="ui-photo-content">
      <p className="ui-photo-eyebrow">
        <span className="ui-photo-pill">
          {eyebrow}
          {code ? ' ' : null}
          {code && (
            <span className="ui-photo-pill__code" data-shared={shared('project-code')}>
              {code}
            </span>
          )}
        </span>
        {monthLabel && <span className="ui-photo-pill ui-photo-pill--accent">{monthLabel}</span>}
      </p>
      <Heading className="ui-photo-title" data-shared={shared('project-name')}>
        <span>{title}</span>
        {accentLine && <span className="ui-photo-accent">{accentLine}</span>}
      </Heading>
      {subtitle && <p className="ui-photo-subtitle">{subtitle}</p>}
      {children}
    </div>
  );
}
