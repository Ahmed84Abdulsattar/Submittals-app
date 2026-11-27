'use client';

import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { cx, threeLetterMonth } from '@innovo/ui';
import type { MonthStatus } from '@innovo/contracts';
import { formatMonth } from '@/shared/kpi';
import { progressMessages } from '../messages';
import { LiveDot, MonthSeal } from './month-seal';

const text = progressMessages.axis;

const monthShort = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const shortOf = (month: string): string => threeLetterMonth(monthShort.format(new Date(`${month}-01T00:00:00Z`)));

export interface MonthAxisProps {
  /** The chart's months, oldest first (the API's 12-month window). */
  columns: readonly string[];
  /** The months the API lists with their state; a column without one has nothing to show and is not selectable. */
  statuses: readonly MonthStatus[];
  selected: string | null;
  onSelect: (month: string) => void;
  /** The month an admin has just closed or re-closed: its seal is stamped. */
  sealed?: string | null;
}

function stateName(status: MonthStatus | undefined): string {
  if (!status) return text.stateNone;
  if (status.state === 'LIVE') return text.stateLive;
  if (status.state === 'NOT_CLOSED') return text.stateNotClosed;
  return text.stateClosed(status.latestVersion ?? 1);
}

/** Above the label: the seal of a closed month, the live dot, or an empty slot of the same height. */
function Mark({ status, stamp }: { status: MonthStatus | undefined; stamp: boolean }) {
  if (status?.state === 'CLOSED')
    return <MonthSeal version={status.latestVersion ?? 1} stamp={stamp} />;
  if (status?.state === 'LIVE') return <LiveDot />;
  return null;
}

/** Under the label: "Live" or "v2" (the state shows once, as a word, never only as a colour). */
function Caption({ status }: { status: MonthStatus | undefined }) {
  if (status?.state === 'LIVE')
    return (
      <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] max-sm:sr-only">
        {text.live}
      </span>
    );
  if (status?.state === 'CLOSED')
    return (
      <span className="text-[0.6875rem] font-medium text-fg-muted">
        v{status.latestVersion ?? 1}
      </span>
    );
  return <span className="text-[0.6875rem]">&nbsp;</span>;
}

/** Arrow keys, Home and End move between the selectable months (radio group: moving selects). */
function nextIndex(key: string, from: number, enabled: readonly number[]): number | null {
  const at = enabled.indexOf(from);
  if (key === 'Home') return enabled[0] ?? null;
  if (key === 'End') return enabled[enabled.length - 1] ?? null;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return enabled[Math.max(0, at - 1)] ?? null;
  if (key === 'ArrowRight' || key === 'ArrowDown')
    return enabled[Math.min(enabled.length - 1, at + 1)] ?? null;
  return null;
}

interface AxisMonthProps {
  month: string;
  status: MonthStatus | undefined;
  checked: boolean;
  focusable: boolean;
  stamp: boolean;
  onSelect: (month: string) => void;
  onKey: (e: KeyboardEvent<HTMLButtonElement>) => void;
}

function tone(status: MonthStatus | undefined, checked: boolean): string {
  if (!status) return 'cursor-not-allowed font-medium text-fg-disabled';
  return cx('cursor-pointer hover:bg-hover', checked ? 'font-semibold text-fg' : 'font-medium text-fg-muted');
}

/** One month of the axis: 44 px tall, the mark above the short month, its state word below. */
function AxisMonth({ month, status, checked, focusable, stamp, onSelect, onKey }: AxisMonthProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-label={text.name(formatMonth(month), stateName(status))}
      disabled={!status}
      tabIndex={focusable ? 0 : -1}
      onClick={() => onSelect(month)}
      onKeyDown={onKey}
      className={cx(
        'ui-focus flex min-h-11 min-w-0 flex-col items-center justify-end gap-0.5 rounded-lg px-0.5 py-1 text-caption transition-colors duration-(--motion-hover)',
        tone(status, checked),
      )}
    >
      <span className="flex h-5 items-center justify-center">
        <Mark status={status} stamp={stamp} />
      </span>
      {/* At 360 px twelve months leave about 22 px each: the initial there, the short name from 640 px. */}
      <span aria-hidden="true" className="whitespace-nowrap sm:hidden">{shortOf(month).charAt(0)}</span>
      <span aria-hidden="true" className="hidden whitespace-nowrap sm:inline">{shortOf(month)}</span>
      <Caption status={status} />
    </button>
  );
}

/** One equal column per month: the chart card insets the axis to the plot's columns (ProgressChart `axis`). */
function axisStyle(count: number): CSSProperties {
  return { gridTemplateColumns: `repeat(${Math.max(1, count)}, minmax(0, 1fr))` };
}

/**
 * The chart's month axis as the selector (v4 14.3 Progress, audit D54): 44 px month buttons in the chart's columns, a seal above each
 * closed month, "Live" with a static dot on the current one. Click or arrow keys pick a month; the figures follow.
 */
export function MonthAxis({ columns, statuses, selected, onSelect, sealed = null }: MonthAxisProps) {
  const group = useRef<HTMLDivElement>(null);
  const byMonth = new Map(statuses.map((s) => [s.month, s]));
  const enabled = columns.flatMap((m, i) => (byMonth.has(m) ? [i] : []));
  const focusable = columns.includes(selected ?? '') ? selected : columns[enabled[enabled.length - 1] ?? -1];
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const to = nextIndex(e.key, from, enabled);
    const month = to === null ? undefined : columns[to];
    if (month === undefined || to === null) return;
    e.preventDefault();
    onSelect(month);
    group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[to]?.focus();
  };
  return (
    <div ref={group} role="radiogroup" aria-label={text.label} data-testid="month-axis" className="grid" style={axisStyle(columns.length)}>
      {columns.map((month, index) => (
        <AxisMonth
          key={month}
          {...{ month, onSelect }}
          status={byMonth.get(month)}
          checked={month === selected}
          focusable={month === focusable}
          stamp={sealed === month}
          onKey={(e) => onKey(e, index)}
        />
      ))}
    </div>
  );
}
