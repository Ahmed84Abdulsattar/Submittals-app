'use client';

import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Button, MonthStateTag, monthStateLabel } from '@innovo/ui';
import type { MonthStatus } from '@innovo/contracts';
import { formatMonth } from '@/shared/kpi';
import { tagState } from '../lib/month-state';
import { progressMessages } from '../messages';
import { MonthsList, type MonthsListProps } from './months-list';

const text = progressMessages.months;

/** Esc and an outside tap close the panel (Esc returns focus to the button), like the status key popover. */
function useDismiss(open: boolean, close: () => void, root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      root.current?.querySelector('button')?.focus();
    };
    const onOutside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [open, close, root]);
}

/** Wraps a handler so the panel closes once the choice is made. */
const thenClose = (close: () => void, fn: (month: string) => void) => (month: string) => {
  fn(month);
  close();
};

/**
 * The month selector: a button showing the month on screen (with its state), opening a glass popover with the month
 * list (closed months with their version, ended months not closed, the live month). It replaces the always-open column.
 */
export function MonthPicker(props: MonthsListProps & { current: MonthStatus | undefined }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const close = () => setOpen(false);
  useDismiss(open, close, root);
  const { current, ...list } = props;
  return (
    <div ref={root} className="relative inline-block">
      <h2 className="m-0">
      <Button
        variant="secondary"
        trailingIcon="chevron-down"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={current ? text.pickerFor(formatMonth(current.month), monthStateLabel(tagState(current))) : text.picker}
        onClick={() => setOpen((v) => !v)}
      >
        {/* A space before the tag: the visible text is "October 2026 Live", which the name starts with (WCAG 2.5.3). */}
        <span>{current ? formatMonth(current.month) : text.picker}</span>{' '}
        {current && <MonthStateTag state={tagState(current)} />}
      </Button>
      </h2>
      <div
        id={panelId}
        hidden={!open}
        style={{ transformOrigin: 'top left', animation: 'ui-popover var(--motion-popover) var(--ease-spring)' }}
        className="ui-motion absolute inset-s-0 top-full z-30 mt-2 max-h-[min(28rem,70vh)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto glass-overlay rounded-xl p-1 text-fg"
      >
        <MonthsList
          {...list}
          onSelect={thenClose(close, list.onSelect)}
          onClose={thenClose(close, list.onClose)}
          onReclose={thenClose(close, list.onReclose)}
        />
      </div>
    </div>
  );
}
