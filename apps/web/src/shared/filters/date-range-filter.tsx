'use client';

import { Button, DatePicker, Icon, Tooltip, cx } from '@innovo/ui';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { filterMessages as text } from './messages';
import type { ReportFilters } from './report-filters';

export interface DateRangeProps {
  filters: Partial<Pick<ReportFilters, 'from' | 'to'>>;
  onChange: (patch: Partial<Pick<ReportFilters, 'from' | 'to'>>) => void;
  /** What the dates are, when not the submission dates of the rows (Lessons: the date of the lesson). */
  label?: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-09-01" to "1 Sep 2026" (fixed month names, so the text never depends on the browser's locale data). */
function shortDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  const name = MONTHS[Number(month) - 1];
  return name && day && year ? `${Number(day)} ${name} ${year}` : iso;
}

/** What the closed button says: "Any date", "1 Sep 2026 – 30 Sep 2026", "From 1 Sep 2026", "Until 30 Sep 2026". */
export function rangeSummary({ from, to }: DateRangeProps['filters']): string {
  if (from && to) return `${shortDate(from)} – ${shortDate(to)}`;
  if (from) return text.dateFrom(shortDate(from));
  if (to) return text.dateUntil(shortDate(to));
  return text.anyDate;
}

/** D53: the same 20 px label line as Field / SegmentedControl (13 px / 500, 16 px info icon), so labels share a baseline. */
const LABEL_LINE = 'flex h-5 items-center gap-1.5 text-caption font-medium leading-5 text-fg';

function DateLegendInfo() {
  return (
    <Tooltip content={text.dateHint}>
      <button type="button" aria-label={text.dateHint} className="ui-focus ui-press ui-pop inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:text-fg">
        <Icon name="info" size={16} />
      </button>
    </Tooltip>
  );
}

/** The two native date inputs ("Submitted from" / "Submitted to"). */
function DateInputs({ filters, onChange, label }: DateRangeProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <DatePicker
        wrapperClassName="w-40 shrink-0"
        label={label === undefined ? text.from : text.plainFrom}
        hideLabel
        value={filters.from ?? ''}
        max={filters.to}
        onChange={(value) => onChange({ from: value === '' ? undefined : value })}
      />
      <span aria-hidden="true" className="text-fg-muted">
        {text.rangeTo}
      </span>
      <DatePicker
        wrapperClassName="w-40 shrink-0"
        label={label === undefined ? text.to : text.plainTo}
        hideLabel
        value={filters.to ?? ''}
        min={filters.from}
        onChange={(value) => onChange({ to: value === '' ? undefined : value })}
      />
    </div>
  );
}

/** One "Date submitted" range laid out in full (the phone panel): two inputs under one legend, the hint in a tooltip. */
export function DateRange(props: DateRangeProps) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className={cx(LABEL_LINE, 'mb-1.5 p-0')}>
        {props.label ?? text.dateRange}
        {props.label === undefined && <DateLegendInfo />}
      </legend>
      <DateInputs {...props} />
    </fieldset>
  );
}

/** Esc (focus back to the button) and a press outside close the popover. */
function useDismiss(open: boolean, close: () => void, root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
      root.current?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus();
    };
    const onOutside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [open, close, root]);
}

interface PopoverPanelProps extends DateRangeProps {
  id: string;
  open: boolean;
  onDone: () => void;
}

/** The popover: the two date inputs, "Any date" (when a range is set) and "Done". */
function RangePanel({ id, open, onDone, ...props }: PopoverPanelProps) {
  const set = Boolean(props.filters.from || props.filters.to);
  return (
    <div
      id={id}
      role="group"
      aria-label={props.label ?? text.dateRange}
      hidden={!open}
      style={{ transformOrigin: 'top left', animation: 'ui-popover var(--motion-popover) var(--ease-panel)' }}
      className="ui-motion glass-overlay absolute start-0 top-full z-30 mt-1 flex w-max max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-xl p-3 text-fg"
    >
      <DateInputs {...props} />
      <div className="flex justify-end gap-2">
        {set && (
          <Button variant="ghost" size="sm" onClick={() => props.onChange({ from: undefined, to: undefined })}>
            {text.dateReset}
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={onDone}>
          {text.dateDone}
        </Button>
      </div>
    </div>
  );
}

const triggerClass =
  'ui-focus ui-field ui-tint inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-field-edge bg-field px-3 text-base text-fg shadow-[var(--field-inset)] hover:border-field-edge-hover hover:bg-field-hover';

/**
 * "Date submitted" in a one-row toolbar: a 44 px button that states the range ("Any date", "1 Sep 2026 – 30 Sep
 * 2026") and opens a popover with the two date inputs, so the row keeps its width (docs/design/v2-direction.md 14.3).
 */
export function DateRangeButton(props: DateRangeProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const close = () => setOpen(false);
  useDismiss(open, close, root);
  const summary = rangeSummary(props.filters);
  const set = Boolean(props.filters.from || props.filters.to);
  return (
    <div ref={root} className="relative flex min-w-0 shrink-0 flex-col gap-1.5">
      <span className={LABEL_LINE}>
        {props.label ?? text.dateRange}
        {props.label === undefined && <DateLegendInfo />}
      </span>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${props.label ?? text.dateRange}: ${summary}`}
        onClick={() => setOpen((v) => !v)}
        className={triggerClass}
      >
        <Icon name="calendar" size={20} className="text-fg-muted" />
        <span className={set ? 'whitespace-nowrap font-medium' : 'whitespace-nowrap text-fg-muted'}>{summary}</span>
        <Icon name="chevron-down" size={16} className={open ? 'ui-chevron-turn rotate-180' : 'ui-chevron-turn'} />
      </button>
      <RangePanel {...props} id={panelId} open={open} onDone={close} />
    </div>
  );
}
