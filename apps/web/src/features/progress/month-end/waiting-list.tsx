import { useEffect, useId, useRef, useState } from 'react';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { Button, Icon, cx } from '@innovo/ui';
import { formatMonth } from '@/shared/kpi';
import { CloseOlder } from './close-older';
import { monthEndMessages } from './messages';
import { isSame } from './waiting-months';
import { WaitingRow } from './waiting-row';
import { WaitingTools, type WaitingFilterState } from './waiting-tools';

const m = monthEndMessages.waiting;

interface WaitingListProps {
  /** Every open month, in closing order. */
  items: readonly MonthAwaitingClose[];
  state: WaitingFilterState;
  projectId: string;
  month: string;
  /** A row was chosen: the report has to be in view. */
  onPick: () => void;
}

/** Scrolls the list itself, never the page, until the chosen row is in it. */
function useChosenInView(chosen: string) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector('[aria-current="true"]');
    if (!box || !row) return;
    const [outer, inner] = [box.getBoundingClientRect(), row.getBoundingClientRect()];
    if (inner.top < outer.top) box.scrollTop -= outer.top - inner.top;
    else if (inner.bottom > outer.bottom) box.scrollTop += inner.bottom - outer.bottom;
  }, [chosen]);
  return list;
}

interface RowsProps extends Omit<WaitingListProps, 'items' | 'state'> {
  rows: readonly MonthAwaitingClose[];
  /** The picker of narrow screens was opened: only then has the list a height to scroll in. */
  open: boolean;
}

function Rows({ rows, projectId, month, open, onPick }: RowsProps) {
  const list = useChosenInView(`${projectId}:${month}:${open}`);
  return (
    <ul ref={list} aria-label={m.heading} className="m-0 max-h-[50dvh] min-h-0 flex-1 list-none space-y-1 overflow-y-auto overscroll-contain p-0 pe-1 lg:max-h-none">
      {rows.map((item) => (
        <WaitingRow key={`${item.project.id}:${item.month}`} item={item} current={isSame(item, projectId, month)} onPick={onPick} />
      ))}
    </ul>
  );
}

/** The chosen month when the search hides it: what stands beside the list stays named. */
function OpenNow({ item, onPick }: { item: MonthAwaitingClose; onPick: () => void }) {
  return (
    <section aria-label={m.openNow} className="space-y-1">
      <p className="m-0 text-caption text-fg-muted">{m.openNow}</p>
      <ul className="m-0 list-none p-0">
        <WaitingRow item={item} current onPick={onPick} />
      </ul>
    </section>
  );
}

function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <div className="space-y-2">
      <p className="m-0 text-sm">{m.noMatch}</p>
      <Button size="sm" variant="secondary" onClick={onClear}>
        {m.clear}
      </Button>
    </div>
  );
}

interface PickerProps {
  chosen: MonthAwaitingClose | undefined;
  total: number;
  open: boolean;
  controls: string;
  onToggle: () => void;
}

/** Narrow screens: one button with the chosen month instead of the list; the list opens under it. */
function Picker({ chosen, total, open, controls, onToggle }: PickerProps) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="ui-focus ui-press flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-edge-tint bg-tint px-3 py-2 text-start text-fg hover:bg-tint-hover active:bg-tint-press lg:hidden"
    >
      <span className="min-w-0">
        <span className="block text-caption text-fg-muted">{`${m.heading}: ${total}`}</span>{' '}
        <span className="block text-sm font-semibold wrap-anywhere">
          {chosen ? `${chosen.project.code} · ${chosen.project.name}, ${formatMonth(chosen.month)}` : m.choose}
        </span>
      </span>
      <Icon name="chevron-down" size={18} className={cx('shrink-0', open && 'rotate-180')} />
    </button>
  );
}

/**
 * The open months: beside the report, as tall as the window with a scroll of its own; on narrow screens a picker above it.
 */
export function WaitingList({ items, state, projectId, month, onPick }: WaitingListProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { shown, setFilter } = state;
  const chosen = items.find((i) => isSame(i, projectId, month));
  const pick = () => {
    setOpen(false);
    onPick();
  };
  return (
    <nav aria-label={m.heading} className="min-w-0 space-y-3 lg:sticky lg:top-16 lg:self-start">
      <Picker chosen={chosen} total={items.length} open={open} controls={id} onToggle={() => setOpen(!open)} />
      <div id={id} className={cx('flex-col gap-3 lg:flex lg:max-h-[calc(100dvh-13rem)] lg:min-h-80', open ? 'flex' : 'hidden')}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 className="m-0 text-title font-semibold">{m.heading}</h2>
          <p role="status" className="m-0 text-sm text-fg-muted tabular-nums">
            {m.count(shown.length, items.length)}
          </p>
        </div>
        <WaitingTools items={items} state={state} />
        {items.length > 1 && <p className="m-0 text-caption text-fg-muted">{m.order}</p>}
        {chosen && !shown.includes(chosen) && <OpenNow item={chosen} onPick={pick} />}
        {shown.length === 0 ? <NoMatch onClear={() => setFilter({ q: '', month: null })} /> : <Rows rows={shown} {...{ projectId, month, open }} onPick={pick} />}
        <div className="empty:hidden">
          <CloseOlder items={items} projectId={projectId} />
        </div>
      </div>
    </nav>
  );
}
