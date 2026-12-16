import { useId, useState, type ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { FieldLayoutContext } from '../field/field';
import { FilterPanel } from './filter-panel';
import { FilterChips, FilterToggle, type FilterChip } from './filter-parts';

export interface FilterBarProps {
  /** The always-visible controls: Project, Log, Date range (Select / DatePicker / segmented control). */
  primary: ReactNode;
  /** Trailing extras (Key pill, search): grouped with the Filters toggle at the end, wrapping to the next line as one unit. */
  trailing?: ReactNode;
  /** The page's actions (view switch, Export): after the Filters toggle, the last thing in the row on every page. */
  actions?: ReactNode;
  /** Everything else (discipline, group, category, subcontractor, locations, status, revisions, toggles). */
  panel?: ReactNode;
  /** How many filters in the panel are active; drives "Filters (n)". */
  count?: number;
  /** Active filters shown as removable chips under the bar. */
  chips?: readonly FilterChip[];
  onRemoveChip?: (id: string) => void;
  onClearAll?: () => void;
  /** Controlled open state of the panel. Omit to let the bar manage it (starts closed). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Accessible name of the region (default "Filters"). */
  label?: string;
  /** Stick under the page header as sticky overlay glass (88 % fill, 24 px blur, the one blurred bar on a page) (default on). */
  sticky?: boolean;
  className?: string;
}

/**
 * One filter row above everything it scopes (dashboard, register, subcontractors): the primary controls and a
 * "Filters (n)" disclosure that opens an inline panel below the bar (no modal), then the active filters as removable
 * chips with "Clear all". The sticky bar is the one place that uses a backdrop blur. At 360 px the primary controls
 * wrap to full-width rows.
 */
export function FilterBar(props: FilterBarProps) {
  const { primary, trailing, panel, count = 0, chips = [], sticky = true, className } = props;
  const [inner, setInner] = useState(false);
  const open = props.open ?? inner;
  const panelId = useId();
  const toggle = () => {
    props.onOpenChange?.(!open);
    setInner(!open);
  };
  const end = (
    <>
      {trailing}
      {panel !== undefined && (
        <FilterToggle count={count} open={open} onToggle={toggle} panelId={panelId} />
      )}
      {props.actions}
    </>
  );
  return (
    <div
      role="group"
      aria-label={props.label ?? 'Filters'}
      className={cx('z-20 py-3', sticky && 'glass-sticky sticky top-0', className)}
    >
      <FieldLayoutContext.Provider value="inline">
        <FilterRow trailing={end}>{primary}</FilterRow>
        {panel !== undefined && <FilterPanel id={panelId} open={open}>{panel}</FilterPanel>}
      </FieldLayoutContext.Provider>
      <FilterChips
        chips={chips}
        onRemove={props.onRemoveChip ?? noop}
        onClearAll={props.onClearAll ?? noop}
      />
    </div>
  );
}

function noop(): void {}

export interface FilterRowProps {
  children?: ReactNode;
  trailing?: ReactNode;
  /**
   * end (default): the trailing group is pushed to the row end. after: it follows the last field (12 px gap), for rows
   * with no flexible field (no search), so "Filters" never floats alone at the far edge (D53). grow: the group takes
   * the free width and holds a flexible field (the search) first: search and "Filters" wrap together as one unit, so
   * "Filters" is never an orphan on a line of its own (D53).
   */
  trailingAt?: 'end' | 'after' | 'grow';
}

/**
 * The filter row geometry, usable on its own by screens with a custom bar. Fields wrap freely; `trailing` is one end
 * group (shrink-0, same 12 px gap, items bottom-aligned with the fields) that moves to the next line as a unit when
 * the row is full. Nothing is positioned absolutely, so extras can never overlap a field.
 */
const TRAILING = {
  end: 'ms-auto shrink-0 flex-wrap max-sm:ms-0',
  after: 'shrink-0 flex-wrap',
  // D54: the group's floor is its real min-content (search floor + Filters + Export + gaps), not a fixed 20 rem that
  // was smaller than its contents: when it does not fit, the whole group moves to the next line instead of overflowing
  // the page (Register at 1440 was 1471 px wide).
  grow: 'min-w-min flex-1 basis-80 flex-wrap sm:flex-nowrap',
} as const;

export function FilterRow({ children, trailing, trailingAt = 'end' }: FilterRowProps) {
  return (
    <div className="flex flex-wrap items-end gap-3 [&>*]:max-sm:w-full">
      {children}
      {/* No end group, no element: an empty one would still take a gap, and a line of its own on a phone. */}
      {trailing !== undefined && trailing !== null && (
        <div data-filter-end={trailingAt} className={cx('flex items-end gap-3', TRAILING[trailingAt])}>
          {trailing}
        </div>
      )}
    </div>
  );
}
