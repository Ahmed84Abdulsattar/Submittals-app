'use client';

import { useEffect, useRef } from 'react';
import { canAnimate, cx } from '@innovo/ui';
import { formatPercent } from '../project';
import { kpiMessages as text } from './messages';

const WIDTH = 240;
const HEIGHT = 32;
const PAD = 3;

interface Point {
  x: number;
  y: number;
}

/**
 * Plot geometry of a series of rates (drawing only, no KPI maths): x spreads the months evenly, y maps 0 to the
 * bottom and the series' top (at least 100 %) to the top. Months without a rate are skipped.
 */
export function sparklinePoints(values: readonly (number | null)[]): Point[] {
  const top = Math.max(1, ...values.filter((v): v is number => v !== null));
  const step = values.length > 1 ? (WIDTH - PAD * 2) / (values.length - 1) : 0;
  return values.flatMap((v, i) =>
    v === null ? [] : [{ x: PAD + i * step, y: HEIGHT - PAD - (v / top) * (HEIGHT - PAD * 2) }],
  );
}

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  vectorEffect: 'non-scaling-stroke',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

const pathOf = (points: readonly Point[]) =>
  points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

/** First view: the line draws from the start in 900 ms (--ease-move, a clip, so no layout); reduced motion shows it at once (14.4.5). */
function useDraw() {
  const ref = useRef<SVGSVGElement>(null);
  const drawn = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || drawn.current || !canAnimate() || typeof el.animate !== 'function') return;
    drawn.current = true;
    el.animate([{ clipPath: 'inset(-4px 100% -4px -4px)' }, { clipPath: 'inset(-4px -4px -4px -4px)' }], {
      duration: 900,
      easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
    });
  });
  return ref;
}

interface SparklineProps {
  /** Cumulative approval rate per month, oldest first, exactly as the API sent it. */
  values: readonly (number | null)[];
  className?: string;
}

/**
 * The 12-month cumulative approval line at the foot of the Approved column (v4 14.3): 1.5 px line in the series colour (aqua on dark), no axes, the
 * last (live) segment dotted with a dot on the current month.
 */
export function Sparkline({ values, className }: SparklineProps) {
  const points = sparklinePoints(values);
  const solid = pathOf(points.slice(0, -1));
  const tail = pathOf(points.slice(-2));
  const ref = useDraw();
  const rates = values.filter((v): v is number => v !== null);
  const label =
    rates.length > 0
      ? text.trendLabel(formatPercent(rates[0] ?? 0), formatPercent(rates[rates.length - 1] ?? 0))
      : text.trendEmpty;
  const last = points[points.length - 1];
  return (
    <div role="img" aria-label={label} className={cx('relative h-8 w-full', className)} style={{ color: 'var(--series-primary)' }}>
      <svg ref={ref} aria-hidden="true" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="block size-full overflow-visible">
        {points.length > 2 && (
          <path d={solid} {...stroke} />
        )}
        {points.length > 1 && <path d={tail} strokeDasharray="2 3" {...stroke} />}
      </svg>
      {last && (
        <span
          aria-hidden="true"
          className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current"
          style={{ insetInlineStart: `${(last.x / WIDTH) * 100}%`, top: `${(last.y / HEIGHT) * 100}%` }}
        />
      )}
    </div>
  );
}
