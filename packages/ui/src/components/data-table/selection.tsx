import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { usePresence } from '../overlay/dialog-motion';
import type { Column, TableSelection } from './types';

const CHECK = 'ui-focus size-5 shrink-0 cursor-pointer accent-primary';

function SelectAll({ checked, mixed, label, onChange }: { checked: boolean; mixed: boolean; label: string; onChange: () => void }) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed;
  }, [mixed]);
  return <input ref={box} type="checkbox" aria-label={label} checked={checked} onChange={onChange} className={CHECK} />;
}

/** Leading checkbox column: one checkbox per row and a page-wide one in the header (indeterminate when some are). */
export function selectionColumn<Row>(sel: TableSelection<Row>, rows: readonly Row[], getRowId: (row: Row) => string): Column<Row> {
  const chosen = new Set(sel.selectedIds);
  const pageIds = rows.map(getRowId);
  const onPage = pageIds.filter((id) => chosen.has(id)).length;
  const all = pageIds.length > 0 && onPage === pageIds.length;
  const toggleAll = () =>
    sel.onChange(all ? sel.selectedIds.filter((id) => !pageIds.includes(id)) : [...new Set([...sel.selectedIds, ...pageIds])]);
  return {
    id: '__select',
    header: sel.selectAllLabel ?? 'Select all rows on this page',
    headerContent: <SelectAll checked={all} mixed={onPage > 0 && !all} label={sel.selectAllLabel ?? 'Select all rows on this page'} onChange={toggleAll} />,
    width: '3.25rem',
    cell: (row) => {
      const id = getRowId(row);
      return (
        <input type="checkbox" aria-label={sel.rowLabel(row)} checked={chosen.has(id)} onChange={() => sel.onChange(toggleId(sel.selectedIds, id))} className={CHECK} />
      );
    },
  };
}

export const toggleId = (ids: readonly string[], id: string): string[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

/** `x` on a focused row toggles its checkbox (section 14.5 table keys). Native listener on the table surface. */
export function useSelectionKey<Row>(root: RefObject<HTMLElement | null>, sel: TableSelection<Row> | undefined): void {
  const latest = useRef(sel);
  useEffect(() => {
    latest.current = sel;
  });
  const on = Boolean(sel);
  useEffect(() => {
    const el = root.current;
    if (!on || !el) return undefined;
    const onKey = (e: KeyboardEvent) => {
      const id = e.target instanceof HTMLTableRowElement ? e.target.dataset.flipKey : undefined;
      const s = latest.current;
      if (e.key.toLowerCase() !== 'x' || !id || !s || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      s.onChange(toggleId(s.selectedIds, id));
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [root, on]);
}

export interface SelectionBarProps {
  count: number;
  /** Bulk actions (Accept, Reject): Buttons, size sm. */
  actions?: ReactNode;
  onClear: () => void;
  /** Default "n selected". */
  countLabel?: (n: number) => string;
  clearLabel?: string;
  className?: string;
}

/**
 * Floating selection bar (v2-direction section 14.3, Rows to review): appears only after a selection, at the bottom
 * of its surface ("3 selected · Accept · Reject · Clear"), slides up 260 ms and back down 160 ms. Sticky, so it
 * stays in view while a long table scrolls with the page. The count is announced politely.
 */
export function SelectionBar({ count, actions, onClear, countLabel, clearLabel = 'Clear', className }: SelectionBarProps) {
  const { mounted, leaving } = usePresence(count > 0, 160);
  const [shown, setShown] = useState(count);
  if (count > 0 && count !== shown) setShown(count);
  if (!mounted) return null;
  return (
    <div
      role="region"
      aria-label="Selection"
      data-leaving={leaving || undefined}
      className={cx('ui-selection-bar sticky bottom-4 z-20 mx-auto flex w-fit max-w-[calc(100%-2rem)] flex-wrap items-center gap-2 rounded-full glass-overlay py-1.5 ps-4 pe-1.5 shadow-overlay', className)}
    >
      <span aria-live="polite" className="text-sm font-semibold">
        {(countLabel ?? ((n: number) => `${n} selected`))(shown)}
      </span>
      <span aria-hidden="true" className="h-5 w-px bg-line" />
      {actions}
      <button
        type="button"
        onClick={onClear}
        className="ui-focus ui-press inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-sm font-medium text-fg-muted hover:bg-hover hover:text-fg"
      >
        <Icon name="x" size={16} />
        {clearLabel}
      </button>
    </div>
  );
}
