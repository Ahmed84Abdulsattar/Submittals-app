import { useRef } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { useSlidingHighlight } from '../../lib/use-sliding-highlight';
import { Kbd } from '../kbd/kbd';
import type { CommandAction, CommandItem, PaletteSection } from './palette-model';

export const optionId = (base: string, id: string) => `${base}-opt-${id}`;

interface RowProps {
  base: string;
  item: CommandItem;
  active: boolean;
  onHover: () => void;
  onChoose: () => void;
}

function Row({ base, item, active, onHover, onChoose }: RowProps) {
  return (
    <div
      id={optionId(base, item.id)}
      role="option"
      aria-selected={active}
      aria-disabled={item.disabled || undefined}
      // Focus stays in the combobox (aria-activedescendant); the row is reachable by pointer and that input only.
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Enter' && !item.disabled && onChoose()}
      onPointerMove={() => !item.disabled && !active && onHover()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => !item.disabled && onChoose()}
      className={cx(
        'ui-palette-row relative z-10 flex cursor-pointer items-center gap-3 px-3 text-sm',
        item.disabled ? 'cursor-not-allowed text-fg-disabled' : 'text-fg',
      )}
    >
      {item.leading ? (
        <span className="flex shrink-0 items-center">{item.leading}</span>
      ) : (
        item.icon && <Icon name={item.icon} size={18} className={active ? 'text-fg' : 'text-fg-muted'} />
      )}
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{item.label}</span>
        {item.detail && <span className="ms-2 text-fg-muted">{item.detail}</span>}
      </span>
      {item.trailing && <span className="flex shrink-0 items-center gap-2">{item.trailing}</span>}
      {item.actions && item.actions.length > 0 && active && <Kbd shortcut="Tab" />}
      {item.shortcut && <Kbd shortcut={item.shortcut} />}
      {active && !item.actions?.length && <Icon name="chevron-right" size={16} className="text-fg-muted" />}
    </div>
  );
}

export interface PaletteListProps {
  base: string;
  sections: readonly PaletteSection[];
  activeId: string | null;
  onActivate: (id: string) => void;
  onChoose: (item: CommandItem) => void;
  busy?: boolean;
  label: string;
}

/** Grouped listbox with one sliding highlight behind the rows. */
export function PaletteList({ base, sections, activeId, onActivate, onChoose, busy, label }: PaletteListProps) {
  const box = useRef<HTMLDivElement>(null);
  const highlight = useSlidingHighlight(box, activeId ? optionId(base, activeId) : null);
  return (
    <div
      ref={box}
      id={`${base}-list`}
      role="listbox"
      aria-label={label}
      aria-busy={busy || undefined}
      className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2"
    >
      <span ref={highlight} aria-hidden="true" className="ui-slide-hl" />
      {sections.map((s) => (
        <div key={s.id} role="group" aria-labelledby={`${base}-grp-${s.id}`}>
          <div
            id={`${base}-grp-${s.id}`}
            role="presentation"
            className="px-3 pb-1 pt-3 text-overline font-semibold uppercase tracking-wide text-fg-muted"
          >
            {s.label}
          </div>
          {s.items.map((item) => (
            <Row
              key={item.id}
              base={base}
              item={item}
              active={item.id === activeId}
              onHover={() => onActivate(item.id)}
              onChoose={() => onChoose(item)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Turns an item's sub-actions into one section of rows (Tab on a project: Register, Progress, Settings). */
export function actionSection(item: CommandItem): PaletteSection {
  const items = (item.actions ?? []).map(
    (a: CommandAction): CommandItem => ({ id: `${item.id}::${a.id}`, group: '__actions', label: a.label, icon: a.icon }),
  );
  return { id: '__actions', label: item.label, items };
}
