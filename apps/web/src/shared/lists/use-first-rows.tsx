'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@innovo/ui';

/** Rows of a long list shown before "Show all n". */
export const FIRST_ROWS = 10;

export interface FirstRows<Row> {
  /** The first rows, or all of them once asked for. */
  shown: readonly Row[];
  /** "Show all 24" / "Show fewer", to place under the list; null when every row is shown anyway. */
  toggle: ReactNode;
}

/** A long list inside a page: its first rows, and one button that opens the rest in place. */
export function useFirstRows<Row>(rows: readonly Row[], first: number = FIRST_ROWS): FirstRows<Row> {
  const [open, setOpen] = useState(false);
  if (rows.length <= first) return { shown: rows, toggle: null };
  return {
    shown: open ? rows : rows.slice(0, first),
    toggle: (
      <Button
        variant="tertiary"
        size="sm"
        className="mt-3 self-start"
        aria-expanded={open}
        trailingIcon={open ? 'chevron-up' : 'chevron-down'}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? 'Show fewer' : `Show all ${rows.length}`}
      </Button>
    ),
  };
}
