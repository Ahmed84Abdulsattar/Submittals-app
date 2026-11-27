'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@innovo/ui';

export interface RowMenuItem {
  label: string;
  onSelect: () => void;
}

interface Props {
  /** Accessible name of the button, e.g. "Actions for Project i128". */
  label: string;
  items: readonly RowMenuItem[];
}

const ITEM =
  'ui-focus flex min-h-11 w-full cursor-pointer items-center rounded-md px-3 text-start text-sm font-medium hover:bg-hover focus-visible:bg-hover';

/** Closes on a click outside the button and the menu, and when the window is resized (the position would be stale). */
function useDismiss(open: boolean, close: () => void, inside: readonly RefObject<HTMLElement | null>[]) {
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e: MouseEvent) => {
      if (!inside.some((r) => r.current?.contains(e.target as Node))) close();
    };
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('resize', close);
    };
  }, [open, close, inside]);
}

/** Moves focus between the items with the arrow keys, Home and End (WAI-ARIA menu button pattern). */
function moveFocus(e: KeyboardEvent<HTMLDivElement>, close: () => void) {
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  const next: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 };
  if (e.key === 'Escape' || e.key === 'Tab') {
    if (e.key === 'Escape') e.preventDefault();
    close();
    return;
  }
  const target = next[e.key];
  if (target === undefined) return;
  e.preventDefault();
  items[(target + items.length) % items.length]?.focus();
}

interface PanelProps {
  label: string;
  items: readonly RowMenuItem[];
  pos: { top: number; right: number };
  menu: RefObject<HTMLDivElement | null>;
  /** Close and give the focus back to the button. */
  close: () => void;
}

/** The list, in a portal with a fixed position, so the table's scroll region and the glass card never clip it. */
function MenuPanel({ label, items, pos, menu, close }: PanelProps) {
  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={(e) => moveFocus(e, close)}
      style={{ top: pos.top, right: pos.right }}
      className="fixed z-50 w-44 rounded-lg border border-line bg-card p-1 text-fg shadow-overlay"
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            close();
            item.onSelect();
          }}
          className={ITEM}
        >
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}

/** A small "Actions" menu button for a table row or card. Clicks and keys inside do not open the row. */
export function RowMenu({ label, items }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const [inside] = useState(() => [button, menu] as const);
  const [dismiss] = useState(() => () => setOpen(false));
  useDismiss(open, dismiss, inside);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  }, [open]);
  const toggle = () => {
    const r = button.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
    setOpen((v) => !v);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        className="ui-focus inline-grid size-11 cursor-pointer place-items-center rounded-md hover:bg-hover aria-expanded:bg-hover"
      >
        <Icon name="chevron-down" size={18} />
      </button>
      {open && <MenuPanel label={label} items={items} pos={pos} menu={menu} close={close} />}
    </>
  );
}
