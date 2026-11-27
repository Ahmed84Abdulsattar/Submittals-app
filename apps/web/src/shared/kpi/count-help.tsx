'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon, cx } from '@innovo/ui';
import { kpiMessages as text } from './messages';

interface CountHelpProps {
  /** The figure's label, for the button's accessible name ("How is Overdue counted?"). */
  label: string;
  /** The rule in plain words (docs/05 section 10.9). */
  help: string;
  /** Opens the register on what the figure counts; omitted when the register cannot filter on it. */
  onOpen?: () => void;
  className?: string;
}

/** 18 rem panel, 8 px under the button, aligned to its start and kept 16 px inside the viewport. */
const GAP = 8;
const MARGIN = 16;
const PANEL_W = 288;

interface Place {
  top: number;
  left: number;
}

function placeOf(button: HTMLElement): Place {
  const r = button.getBoundingClientRect();
  const width = Math.min(PANEL_W, window.innerWidth - 2 * MARGIN);
  return { top: r.bottom + GAP, left: Math.max(MARGIN, Math.min(r.left, window.innerWidth - MARGIN - width)) };
}

/** Follows the button while open (the panel is `fixed`, the page scrolls). */
function usePlace(open: boolean, button: RefObject<HTMLButtonElement | null>): Place | null {
  const [place, setPlace] = useState<Place | null>(null);
  useLayoutEffect(() => {
    if (!open || !button.current) return undefined;
    const update = () => button.current && setPlace(placeOf(button.current));
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, button]);
  return open ? place : null;
}

/** The panel lives at the end of the page: Tab past its last control (or Shift+Tab out of it) returns to the button. */
function leavesPanel(e: KeyboardEvent, panel: HTMLElement | null): boolean {
  if (e.key !== 'Tab' || !panel?.contains(document.activeElement)) return false;
  const controls = [...panel.querySelectorAll<HTMLElement>('button, a[href]')];
  const at = controls.indexOf(document.activeElement as HTMLElement);
  return e.shiftKey ? at <= 0 : at === controls.length - 1;
}

type Refs = { button: RefObject<HTMLElement | null>; panel: RefObject<HTMLElement | null> };

/** Closes on Esc or Tab out of the panel (focus back to the button) and on a press outside the button and the panel. */
function useDismiss(open: boolean, close: (refocus: boolean) => void, { button, panel }: Refs) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && !leavesPanel(e, panel.current)) return;
      e.preventDefault();
      close(true);
    };
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!button.current?.contains(target) && !panel.current?.contains(target)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [open, close, button, panel]);
}

/**
 * "How is this counted?" (v4 14.5): a 16 px info button on every KPI label that opens a small popover with the rule
 * and, where the register can show them, "Open these in the register". Click, tap and keyboard; Esc closes.
 * The panel is portalled to the overlay layer (fixed, z 60 like the menus and tooltips): inside the ledger band it sat in
 * its column's stacking context, so the next columns' status letters drew over it and the band's rounded clip cut it.
 */
export function CountHelp({ label, help, onOpen, className }: CountHelpProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const place = usePlace(open, button);
  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);
  useDismiss(open, close, { button, panel });
  const shown = place !== null;
  useEffect(() => {
    if (shown) panel.current?.focus(); // into the dialog once it appears, so the keyboard reaches its button next
  }, [shown]);
  return (
    <span className={cx('relative z-10 inline-flex', className)}>
      <button
        ref={button}
        type="button"
        aria-label={text.howCountedOf(label)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="ui-focus ui-press ui-pop relative inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-fg-muted before:absolute before:-inset-3 before:content-[''] hover:bg-hover hover:text-fg active:bg-selected"
      >
        <Icon name="info" size={16} />
      </button>
      {place &&
        createPortal(
          <HelpPanel id={panelId} panel={panel} place={place} help={help} onOpen={onOpen} />,
          document.body,
        )}
    </span>
  );
}

interface HelpPanelProps extends Pick<CountHelpProps, 'help' | 'onOpen'> {
  id: string;
  panel: RefObject<HTMLDivElement | null>;
  place: Place;
}

function HelpPanel({ id, panel, place, help, onOpen }: HelpPanelProps) {
  return (
    <div
      ref={panel}
      id={id}
      role="dialog"
      aria-label={text.howCounted}
      tabIndex={-1}
      style={{ top: place.top, left: place.left, transformOrigin: 'top left', animation: 'ui-popover var(--motion-popover) var(--ease-panel)' }}
      className="ui-motion fixed z-60 w-72 max-w-[calc(100vw-2rem)] glass-overlay rounded-xl p-3 text-start text-sm font-normal text-fg shadow-overlay outline-none"
    >
      <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.06em] text-fg-muted">{text.howCounted}</span>
      <span className="block leading-5">{help}</span>
      {onOpen && (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onOpen}>
          {text.openInRegister}
        </Button>
      )}
    </div>
  );
}
