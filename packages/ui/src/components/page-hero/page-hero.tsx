import { useState, type ReactNode } from 'react';
import { ConcentricCircles } from '../empty-state/concentric-circles';
import { cx } from '../../lib/cx';
import { useOncePerSession } from '../../lib/use-once-per-session';

export interface PageHeroProps {
  title: string;
  subtitle?: string;
  /** Buttons or filters, shown at the inline end of the title row. */
  actions?: ReactNode;
  /** Content under the title, typically a row of `KpiTile variant="hero"` (the glass plates in the tray). */
  children?: ReactNode;
  /** One light sweep per browser session, after the tiles have landed (default on). Never loops. */
  sweep?: boolean;
  className?: string;
}

/** Keylines are strongest at the top edge and gone before the tile row. */
const FADE = {
  maskImage: 'linear-gradient(to bottom, #000 0%, transparent 100%)',
  WebkitMaskImage: 'linear-gradient(to bottom, #000 0%, transparent 100%)',
} as const;

/** The page's one graphic. It fades out above the tiles: the brand rule is never behind data. */
function FadingCircles() {
  return (
    <div
      aria-hidden="true"
      style={FADE}
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-32 overflow-hidden"
    >
      <ConcentricCircles
        size={360}
        className="ui-motion absolute -top-24 -inset-e-16 text-aqua opacity-10"
      />
    </div>
  );
}

/** The light band that crosses the hero once. It unmounts itself when it is done. */
function Sweep() {
  const [done, setDone] = useState(false);
  if (done) return null;
  return <span aria-hidden="true" className="ui-hero-sweep" onAnimationEnd={() => setDone(true)} />;
}

/**
 * The dark slate instrument panel that opens the dashboard (the "Lightbox" hero): a 28 px glass tray (smoked slate, 40 px blur), 10 px around the
 * glass tiles, a soft aqua glow behind the page's one graphic (keyline concentric circles) and a single light sweep
 * per session. Slate and white are fixed (the panel is slate in both themes). Do not also place an EmptyState
 * graphic on the same page.
 */
export function PageHero({
  title,
  subtitle,
  actions,
  children,
  sweep = true,
  className,
}: PageHeroProps) {
  const playSweep = useOncePerSession('innovo.hero-sweep') && sweep;
  return (
    <header
      className={cx(
        'glass-hero ui-on-dark relative isolate overflow-hidden rounded-3xl p-2.5 text-hero-fg',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="ui-hero-glow pointer-events-none absolute -top-48 -inset-e-32 -z-10"
      />
      <FadingCircles />
      {playSweep && <Sweep />}
      <div className="relative flex flex-wrap items-start justify-between gap-3 px-3 pt-3 sm:px-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-hero-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="relative mt-4">{children}</div>}
    </header>
  );
}
