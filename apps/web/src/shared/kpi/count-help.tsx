'use client';

import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon, cx, useAnchoredLayer, useDismiss, type LayerPlace, type LayerRules } from '@innovo/ui';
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
const MARGIN = 16;
const PANEL: LayerRules = { gap: 8, edge: MARGIN, width: () => Math.min(288, window.innerWidth - 2 * MARGIN) };

/** The panel lives at the end of the page: Tab past its last control (or Shift+Tab out of it) returns to the button. */
function leavesPanel(e: KeyboardEvent, panel: HTMLElement | null): boolean {
  if (e.key !== 'Tab' || !panel?.contains(document.activeElement)) return false;
  const controls = [...panel.querySelectorAll<HTMLElement>('button, a[href]')];
  const at = controls.indexOf(document.activeElement as HTMLElement);
  return e.shiftKey ? at <= 0 : at === controls.length - 1;
}

function useTabOut(open: boolean, panel: RefObject<HTMLElement | null>, onLeave: () => void) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (!leavesPanel(e, panel.current)) return;
      e.preventDefault();
      onLeave();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, panel, onLeave]);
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
  const { place, measure } = useAnchoredLayer(open, button, PANEL);
  const close = () => setOpen(false);
  useDismiss(open, close, button, panel);
  useTabOut(open, panel, () => {
    close();
    button.current?.focus();
  });
  useEffect(() => {
    if (open) panel.current?.focus(); // into the dialog once it appears, so the keyboard reaches its button next
  }, [open]);
  return (
    <span className={cx('relative z-10 inline-flex', className)}>
      <button
        ref={button}
        type="button"
        aria-label={text.howCountedOf(label)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          measure();
          setOpen((v) => !v);
        }}
        className="ui-focus ui-press ui-pop relative inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-fg-muted before:absolute before:-inset-3 before:content-[''] hover:bg-hover hover:text-fg active:bg-selected"
      >
        <Icon name="info" size={16} />
      </button>
      {open &&
        place &&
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
  place: LayerPlace;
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
