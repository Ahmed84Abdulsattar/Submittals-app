import type { CSSProperties } from 'react';

const GHOST_BARS = [0.62, 0.44, 0.78, 0.35, 0.56, 0.7, 0.28, 0.5];

/**
 * Chart skeleton: the real gridlines with ghost marks at 12 % (bars, rows of percent bars, or a ring), so the card
 * does not change shape when the data lands.
 */
export function ChartSkeleton({ kind = 'bars', height = 280 }: { kind?: 'bars' | 'rows' | 'donut'; height?: number }) {
  const grid: CSSProperties = {
    height,
    backgroundImage: 'linear-gradient(to top, var(--line) 1px, transparent 1px)',
    backgroundSize: '100% 25%',
  };
  if (kind === 'donut') {
    return (
      <div aria-hidden="true" className="flex items-center justify-center" style={{ height }}>
        <span className="ui-ghost block size-48 rounded-full [mask:radial-gradient(circle,transparent_58%,black_59%)]" />
      </div>
    );
  }
  if (kind === 'rows') {
    return (
      <div aria-hidden="true" className="flex flex-col justify-around" style={{ height }}>
        {GHOST_BARS.map((w, i) => (
          <span key={i} className="ui-ghost block h-4 rounded-sm" style={{ inlineSize: `${w * 100}%` }} />
        ))}
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="flex items-end justify-around gap-3 px-2" style={grid}>
      {GHOST_BARS.map((h, i) => (
        <span key={i} className="ui-ghost block w-4 rounded-t-sm" style={{ blockSize: `${h * 100}%` }} />
      ))}
    </div>
  );
}
