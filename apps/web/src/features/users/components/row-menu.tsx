'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '@innovo/ui';

export interface RowMenuItem {
  id: string;
  label: string;
  onSelect: () => void;
  /** Separated at the menu's end (Disable). */
  danger?: boolean;
  disabled?: boolean;
}

interface RowMenuProps {
  /** Accessible name of the trigger, e.g. "Actions for Elena Engineer". */
  label: string;
  items: readonly RowMenuItem[];
  /** Why an action is missing: the menu's last line, read out when the menu opens. */
  note?: string | undefined;
}

interface Anchor {
  top: number;
  end: number;
}

/** The menu sits in a fixed layer under its trigger (portalled to the body), so a table's scroll area never clips it. */
function anchorOf(el: HTMLElement): Anchor {
  const r = el.getBoundingClientRect();
  return { top: r.bottom + 4, end: Math.max(8, window.innerWidth - r.right) };
}

function focusItem(menu: HTMLElement | null, step: 1 | -1 | 'first' | 'last') {
  const items = Array.from(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
  if (items.length === 0) return;
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  const next = step === 'first' ? 0 : step === 'last' ? items.length - 1 : (at + step + items.length) % items.length;
  items[next]?.focus();
}

/** Closes on a press outside trigger and menu, on scroll and on resize (the fixed layer would drift from its trigger). */
function useDismiss(open: boolean, close: () => void, root: React.RefObject<HTMLElement | null>, menuId: string) {
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!root.current?.contains(target) && !document.getElementById(menuId)?.contains(target)) close();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open, close, root, menuId]);
}

/** Arrows / Home / End move between items, Esc closes and returns focus to the trigger, Tab closes. */
function menuKeys(menu: HTMLElement | null, close: () => void, trigger: HTMLButtonElement | null) {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => focusItem(menu, 1),
      ArrowUp: () => focusItem(menu, -1),
      Home: () => focusItem(menu, 'first'),
      End: () => focusItem(menu, 'last'),
      Escape: () => {
        close();
        trigger?.focus();
      },
      Tab: close,
    };
    const run = keys[e.key];
    if (!run) return;
    if (e.key !== 'Tab') e.preventDefault();
    e.stopPropagation();
    run();
  };
}

interface MenuListProps {
  id: string;
  label: string;
  anchor: Anchor;
  items: readonly RowMenuItem[];
  note: string | undefined;
  close: () => void;
  trigger: React.RefObject<HTMLButtonElement | null>;
}

/** Why an action is not offered; the menu is described by it, so a screen reader says it too. */
function MenuNote({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className="mt-1 max-w-56 border-t border-row px-3 py-2 text-caption text-fg-muted">
      {children}
    </p>
  );
}

/** The open menu: a fixed glass layer that scales in from the trigger; the first item takes focus. */
function MenuList({ id, label, anchor, items, note, close, trigger }: MenuListProps) {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => focusItem(menu.current, 'first'), []);
  return (
    <div
      ref={menu}
      id={id}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      aria-describedby={note === undefined ? undefined : `${id}-note`}
      onKeyDown={(e) => menuKeys(menu.current, close, trigger.current)(e)}
      style={{ top: anchor.top, insetInlineEnd: anchor.end }}
      className="glass-overlay fixed z-50 flex min-w-48 origin-top-right flex-col rounded-2xl p-1.5 shadow-lg transition-[opacity,scale,translate] duration-180 ease-(--ease-out-quart) starting:opacity-0 motion-safe:starting:-translate-y-1 motion-safe:starting:scale-96"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          disabled={item.disabled}
          onClick={() => {
            close();
            item.onSelect();
          }}
          className={cx(
            'ui-focus flex min-h-11 cursor-pointer items-center rounded-xl px-3 text-start text-sm transition-colors hover:bg-hover focus-visible:bg-hover disabled:cursor-not-allowed disabled:text-fg-disabled',
            item.danger && 'mt-1 border-t border-row pt-1 text-rejected-ink',
          )}
        >
          {item.label}
        </button>
      ))}
      {note !== undefined && <MenuNote id={`${id}-note`}>{note}</MenuNote>}
    </div>
  );
}

/** The row's one "…" menu (docs/design/v2-direction.md 14.3 Users): menu button pattern, arrows move, Esc closes. */
export function RowMenu({ label, items, note }: RowMenuProps) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = useCallback(() => setAnchor(null), []);
  useDismiss(anchor !== null, close, root, menuId);
  return (
    <span ref={root} className="relative inline-flex">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-controls={anchor ? menuId : undefined}
        onClick={(e) => setAnchor(anchor ? null : anchorOf(e.currentTarget))}
        className="ui-focus ui-press ui-pop inline-flex size-11 cursor-pointer items-center justify-center gap-[3px] rounded-full text-fg-muted transition-colors hover:text-fg"
      >
        {[0, 1, 2].map((i) => (
          <span key={i} aria-hidden="true" className="size-1 rounded-full bg-current" />
        ))}
      </button>
      {/* In a portal: a glass ancestor (backdrop-filter) would otherwise become the fixed layer's containing block. */}
      {anchor &&
        createPortal(<MenuList id={menuId} label={label} anchor={anchor} items={items} note={note} close={close} trigger={trigger} />, document.body)}
    </span>
  );
}
