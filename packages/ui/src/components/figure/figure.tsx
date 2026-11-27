import { useEffect, useState, type CSSProperties } from 'react';
import { cx } from '../../lib/cx';
import { formatCount, formatFigure, type FigureFormat } from '../../lib/format';
import { canAnimateRich } from '../../lib/motion';
import { useTween } from '../../lib/use-tween';
import { toGlyphs, type Glyph } from './glyphs';

export type FigureAnimation = 'roll' | 'tween' | 'none';

export interface FigureProps {
  /** The value from the API (packages/domain computes it; the UI only formats). null = no base, shows "–". */
  value: number | null;
  format?: FigureFormat;
  /** Decimals; default 1 for percent, 0 otherwise. */
  precision?: number;
  /** roll: hero, ledgers, manifests. tween: table cells, secondary lines, chart labels. Default none. */
  animate?: FigureAnimation;
  /** Class for unit glyphs ("%", "d"), e.g. the ledger's 0.45em muted percent sign. */
  unitClassName?: string;
  /** A zero renders in fg-muted (tables, manifests), so the eye lands on non-zero values. */
  mutedZero?: boolean;
  className?: string;
}

const TWEEN_MS = 500;

/** Rich animation is decided once per mount: reduced motion and data-perf=low give `none`. */
function useMode(animate: FigureAnimation): FigureAnimation {
  const [rich] = useState(canAnimateRich);
  return rich ? animate : 'none';
}

/** False for one frame after mount, so a roll starts from 0 on first paint (CSS transitions do the travel). */
function useArmed(enabled: boolean): boolean {
  const [armed, setArmed] = useState(!enabled);
  useEffect(() => {
    if (armed) return undefined;
    const frame = requestAnimationFrame(() => setArmed(true));
    return () => cancelAnimationFrame(frame);
  }, [armed]);
  return armed;
}

/** A 0-9 strip drawn by CSS (generated content), so the DOM text of a rolling figure is only its final value. */
function DigitStrip({ glyph, armed }: { glyph: Glyph; armed: boolean }) {
  const digit = armed ? Number(glyph.char) : 0;
  const style = { '--fig-digit': digit, '--fig-order': glyph.order } as CSSProperties;
  return (
    <span className="ui-fig-slot ui-fig-roll">
      <span className="ui-fig-strip" style={style} />
    </span>
  );
}

interface GlyphsProps {
  text: string;
  roll: boolean;
  armed: boolean;
  unitClassName?: string;
}

/** Static glyphs are real text, except in a roll, where they are generated (data-c) like the strips. */
function Glyphs(p: GlyphsProps) {
  return toGlyphs(p.text).map((g) => {
    if (g.kind === 'digit' && p.roll) return <DigitStrip key={g.key} glyph={g} armed={p.armed} />;
    const cls = g.kind === 'digit' ? 'ui-fig-slot' : cx('ui-fig-glyph', g.kind === 'unit' && p.unitClassName);
    return p.roll ? (
      <span key={g.key} className={cx(cls, 'ui-fig-gen')} data-c={g.char} />
    ) : (
      <span key={g.key} className={cls}>
        {g.char}
      </span>
    );
  });
}

/**
 * A number set in fixed digit slots (0.62em each, centred): the bundled Poppins has proportional digits and no
 * `tnum`, so `tabular-nums` does nothing; slots keep every animated figure the same width while it changes
 * (section 14.4.4). The DOM text is always exactly one copy of the final value: static figures are plain text; a roll
 * draws its glyphs with CSS and keeps the final value in an sr-only span; a tween in progress hides its moving glyphs
 * and exposes the final value, so the accessible name holds the final value from the start.
 */
export function Figure(props: FigureProps) {
  const { value, format = 'count', precision, animate = 'none', mutedZero, className } = props;
  const mode = useMode(animate);
  const armed = useArmed(mode === 'roll');
  const tweened = useTween(value ?? 0, mode === 'tween' && value !== null, TWEEN_MS);
  const final = formatFigure(value, format, precision);
  const text = mode === 'tween' && value !== null ? formatFigure(tweened, format, precision) : final;
  const hidden = mode === 'roll' || text !== final;
  return (
    <span data-figure={final} className={cx('ui-figure', mutedZero && value === 0 && 'text-fg-zero', className)}>
      <span aria-hidden={hidden || undefined} className="ui-figure-glyphs">
        <Glyphs text={text} roll={mode === 'roll'} armed={armed} unitClassName={props.unitClassName} />
      </span>
      {hidden && <span className="sr-only">{final}</span>}
    </span>
  );
}

export interface CountOfProps {
  value: number;
  base: number;
  className?: string;
}

/** "71 of 126": the numbers at 500, "of" at 400 muted (section 14.2). */
export function CountOf({ value, base, className }: CountOfProps) {
  return (
    <span className={cx('whitespace-nowrap', className)}>
      <span className="font-medium">{formatCount(value)}</span>{' '}
      <span className="font-normal text-fg-muted">of</span>{' '}
      <span className="font-medium">{formatCount(base)}</span>
    </span>
  );
}
