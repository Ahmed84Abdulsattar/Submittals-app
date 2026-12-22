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
        'ui-focus ui-tint relative -mb-px inline-flex min-h-11 cursor-pointer shrink-0 items-center gap-1.5 rounded-t-sm border-b-2 px-3 text-sm',
        'focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:text-fg-disabled',
        on
          ? 'border-fg font-semibold text-fg'
          : 'border-transparent font-medium text-fg-muted hover:border-line hover:text-fg',
      )}
    >
      {item.label}
      {item.count !== undefined && <span className="font-normal text-fg-muted tabular-nums">{item.count}</span>}
    </button>
  );
}

/**
 * Underline tabs for switching views: a row on a 1 px line, the selected tab with a 2 px slate underline and 600 text,
 * a count as plain muted text. (Filter values use SegmentedControl, so a view switch never looks like a filter.)
 * WAI-ARIA tabs: arrows / Home / End move and select, Tab enters the panel. Scrolls sideways at 360 px.
 */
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
        className="flex max-w-full gap-2 overflow-x-auto border-b border-line"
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
