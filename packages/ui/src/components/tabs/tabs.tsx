import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '../../lib/cx';

export interface TabItem {
  id: string;
  label: string;
  /** Small count shown after the label (e.g. open issues). */
  count?: number;
  disabled?: boolean;
  /** Panel content. Only the selected panel is rendered. */
  panel: ReactNode;
}

export interface TabsProps {
  items: readonly TabItem[];
  /** Accessible name of the tab list. */
  label: string;
  /** Controlled selected tab id. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  className?: string;
}

/** Id of the tab a navigation key moves to, or undefined for other keys. */
function targetTab(
  enabled: readonly TabItem[],
  selected: string,
  key: string,
): TabItem | undefined {
  const at = enabled.findIndex((i) => i.id === selected);
  const n = enabled.length;
  const jump: Record<string, number> = {
    ArrowRight: (at + 1) % n,
    ArrowLeft: (at - 1 + n) % n,
    Home: 0,
    End: n - 1,
  };
  return enabled[jump[key] ?? -1];
}

function useTabState({ items, value, defaultValue, onValueChange }: TabsProps) {
  const [inner, setInner] = useState(defaultValue ?? items.find((i) => !i.disabled)?.id ?? '');
  const selected = value ?? inner;
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const select = (id: string) => {
    if (value === undefined) setInner(id);
    onValueChange?.(id);
    refs.current.get(id)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const target = targetTab(
      items.filter((i) => !i.disabled),
      selected,
      e.key,
    );
    if (!target) return;
    e.preventDefault();
    select(target.id);
  };
  const register = (id: string, el: HTMLButtonElement | null) => {
    if (el) refs.current.set(id, el);
    else refs.current.delete(id);
  };
  return { selected, select, onKeyDown, register };
}

interface TabButtonProps {
  item: TabItem;
  on: boolean;
  baseId: string;
  onSelect: (id: string) => void;
  onKeyDown: (e: KeyboardEvent) => void;
  register: (id: string, el: HTMLButtonElement | null) => void;
}

function TabButton({ item, on, baseId, onSelect, onKeyDown, register }: TabButtonProps) {
  return (
    <button
      ref={(el) => register(item.id, el)}
      type="button"
      role="tab"
      id={`${baseId}-tab-${item.id}`}
      aria-selected={on}
      aria-controls={`${baseId}-panel-${item.id}`}
      tabIndex={on ? 0 : -1}
      disabled={item.disabled}
      onClick={() => onSelect(item.id)}
      onKeyDown={onKeyDown}
      className={cx(
        'ui-focus ui-press relative inline-flex min-h-11 cursor-pointer shrink-0 items-center gap-2 rounded-full px-4 text-sm',
        'focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:text-fg-disabled',
        on
          ? 'bg-card font-semibold text-fg shadow-(--glass-shadow)'
          : 'font-medium text-fg-muted hover:bg-tint-hover hover:text-fg active:bg-tint-press',
      )}
    >
      {item.label}
      {item.count !== undefined && (
        <span className="rounded-full bg-tint px-2 text-xs font-medium text-fg-muted">
          {item.count}
        </span>
      )}
    </button>
  );
}

/** Pill-segment tabs (v2.1, a tinted track with a white selected pill). WAI-ARIA tabs: arrows / Home / End move and select, Tab enters the panel. Scrolls sideways at 360px. */
export function Tabs(props: TabsProps) {
  const { items, label, className } = props;
  const baseId = useId();
  const { selected, select, onKeyDown, register } = useTabState(props);
  const active = items.find((i) => i.id === selected);

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={label}
        className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-tint p-1"
      >
        {items.map((item) => (
          <TabButton
            key={item.id}
            item={item}
            on={item.id === selected}
            baseId={baseId}
            onSelect={select}
            onKeyDown={onKeyDown}
            register={register}
          />
        ))}
      </div>
      {active && (
        <div
          role="tabpanel"
          id={`${baseId}-panel-${active.id}`}
          aria-labelledby={`${baseId}-tab-${active.id}`}
          tabIndex={0}
          className="ui-focus pt-4"
        >
          {active.panel}
        </div>
      )}
    </div>
  );
}
