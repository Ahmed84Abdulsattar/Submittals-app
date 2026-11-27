import type { CSSProperties, ReactNode } from 'react';

export interface StripCell {
  id: string;
  /** 11 / 600 caps overline. */
  label: string;
  /** 14 / 500 value. */
  value: ReactNode;
  /** Muted line under the value. */
  note?: ReactNode;
  /** The cell's "Change" pill. */
  action?: ReactNode;
}

/**
 * The detected values as a ruled title-block strip (v4 §14.3): cells divided by 1 px hairlines, label above value;
 * stacked at 360. Each value flips in on mount, 80 ms after the previous cell (reduced motion: no movement).
 */
export function ManifestStrip({ cells, label }: { cells: readonly StripCell[]; label: string }) {
  return (
    <dl
      aria-label={label}
      className="grid divide-y divide-hair rounded-[14px] border border-hair sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse"
    >
      {cells.map((cell, i) => (
        <div key={cell.id} className="flex min-w-0 flex-col gap-0.5 px-4 py-3">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">{cell.label}</dt>
          <dd className="overflow-clip">
            <span
              style={{ '--flip-delay': `${i * 80}ms` } as CSSProperties}
              className="flip-in block text-sm font-medium [overflow-wrap:anywhere]"
            >
              {cell.value}
            </span>
          </dd>
          {cell.note !== undefined && <dd className="text-xs text-fg-muted">{cell.note}</dd>}
          {cell.action !== undefined && <dd className="mt-1">{cell.action}</dd>}
        </div>
      ))}
    </dl>
  );
}
