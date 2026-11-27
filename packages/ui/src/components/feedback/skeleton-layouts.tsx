import { useEffect, useState, type CSSProperties } from 'react';
import { cx } from '../../lib/cx';
import { Skeleton } from './spinner';

export interface LoadingGateOptions {
  /** A load must last this long before the skeleton shows (default 200 ms): quick loads never flash one. */
  delay?: number;
  /** Once shown, the skeleton stays at least this long (default 300 ms), then content cross-fades in. */
  minimum?: number;
}

/**
 * Section 14.4.6 skeleton timing: hidden for the first 200 ms of a load, then kept at least 300 ms. Returns true while
 * the skeleton should render; render the content when it is false and the data is there.
 */
export function useLoadingGate(loading: boolean, options: LoadingGateOptions = {}): boolean {
  const { delay = 200, minimum = 300 } = options;
  const [shownAt, setShownAt] = useState<number | null>(null);
  useEffect(() => {
    if (loading && shownAt === null) {
      const timer = window.setTimeout(() => setShownAt(Date.now()), delay);
      return () => window.clearTimeout(timer);
    }
    if (!loading && shownAt !== null) {
      const left = Math.max(0, minimum - (Date.now() - shownAt));
      const timer = window.setTimeout(() => setShownAt(null), left);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [loading, shownAt, delay, minimum]);
  return shownAt !== null;
}

/** Hero ledger skeleton: the asymmetric ledger (lead 4 columns, four columns of 2) with digit-slot blocks. */
export function LedgerSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cx('grid grid-cols-2 gap-4 md:grid-cols-5 lg:grid-cols-12', className)}>
      <div className="col-span-2 flex flex-col gap-3 md:col-span-1 lg:col-span-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-16 w-48" />
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-2 h-6 w-full" />
      </div>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex flex-col gap-3 lg:col-span-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-28" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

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
