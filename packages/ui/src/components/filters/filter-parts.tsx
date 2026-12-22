import { Button } from '../button/button';
import { useRef, type CSSProperties } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { useFlip } from '../../lib/use-flip';
import type { FilterChip } from './filter-chip';
import { useChipMotion } from './use-chip-motion';

export type { FilterChip } from './filter-chip';

export interface FilterChipsProps {
  chips: readonly FilterChip[];
  onRemove: (id: string) => void;
  onClearAll: () => void;
  clearAllLabel?: string;
}

interface ChipItemProps {
  chip: FilterChip;
  leaving: boolean;
  index: number;
  onRemove: (id: string) => void;
}

/** Chips that stay slide to their new place when one is removed (shared FLIP, 220 ms). */
const CHIP_FLIP = { duration: 220 } as const;

/** One removable chip: solid fill, scales in (staggered 30 ms), scales out on removal. */
function ChipItem({ chip, leaving, index, onRemove }: ChipItemProps) {
  return (
    <li
      data-flip-key={chip.id}
      style={{ '--ui-delay': `${Math.min(index, 8) * 30}ms` } as CSSProperties}
      className={cx(
        'inline-flex h-8 max-w-full items-center gap-1 rounded-sm bg-field-edge ps-3 pe-1 text-sm',
        leaving ? 'ui-chip-out' : 'ui-chip-in',
      )}
    >
      <span className="truncate">
        <span className="text-fg-muted">{chip.label}: </span>
        <span className="font-medium">{chip.value}</span>
      </span>
      <button
        type="button"
        disabled={leaving}
        onClick={() => onRemove(chip.id)}
        aria-label={`Remove filter ${chip.label}: ${chip.value}`}
        className="ui-focus ui-press ui-pop inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm hover:bg-hover active:bg-selected"
      >
        <Icon name="x" size={16} />
      </button>
    </li>
  );
}

/** The active filters, each removable with its own button, plus "Clear all". Renders nothing when empty. */
export function FilterChips({
  chips,
  onRemove,
  onClearAll,
  clearAllLabel = 'Clear all',
}: FilterChipsProps) {
  const shown = useChipMotion(chips);
  const list = useRef<HTMLUListElement>(null);
  useFlip(list, CHIP_FLIP);
  if (shown.length === 0) return null;
  return (
    <ul
      ref={list}
      aria-label="Active filters"
      className="m-0 mt-3 flex list-none flex-wrap items-center gap-2 p-0"
    >
      {shown.map(({ chip, leaving }, index) => (
        <ChipItem key={chip.id} {...{ chip, leaving, index }} onRemove={onRemove} />
      ))}
      <li>
        <Button variant="ghost" size="sm" onClick={onClearAll}>
          {clearAllLabel}
        </Button>
      </li>
    </ul>
  );
}

export interface FilterToggleProps {
  /** Number of active filters behind the disclosure; shown as "Filters (3)". */
  count: number;
  open: boolean;
  onToggle: () => void;
  /** id of the panel it controls. */
  panelId: string;
  label?: string;
}

/** "Filters (n)" disclosure button: aria-expanded and aria-controls point at the panel. */
export function FilterToggle({
  count,
  open,
  onToggle,
  panelId,
  label = 'Filters',
}: FilterToggleProps) {
  return (
    <Button
      variant="secondary"
      icon="filter"
      aria-expanded={open}
      aria-controls={panelId}
      onClick={onToggle}
    >
      {count > 0 ? `${label} (${count})` : label}
      <Icon name="chevron-down" size={16} className={cx('ui-chevron-turn ui-nudge-down', open && 'rotate-180')} />
    </Button>
  );
}
