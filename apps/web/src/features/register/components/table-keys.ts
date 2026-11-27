import { useEffect, type RefObject } from 'react';

const ROW = 'tbody tr[tabindex="0"]';

/** The submittal id of a register row (its Ref cell carries it). */
export function rowIdOf(row: Element): string | null {
  return row.querySelector('[data-vt-ref]')?.getAttribute('data-vt-ref') ?? null;
}

function moveFocus(from: HTMLElement, root: HTMLElement, step: 1 | -1): void {
  const rows = [...root.querySelectorAll<HTMLElement>(ROW)];
  const next = rows[rows.indexOf(from) + step];
  next?.focus();
}

const MOVES: Readonly<Record<string, 1 | -1>> = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 };

function handleKey(e: KeyboardEvent, root: HTMLElement): void {
  const row = e.target as HTMLElement;
  if (!row.matches?.(ROW) || e.altKey || e.ctrlKey || e.metaKey) return;
  const step = MOVES[e.key];
  if (step === undefined) return;
  e.preventDefault();
  moveFocus(row, root, step);
}

/**
 * Keys of a focused register row (v2-direction 14.5): `j` / `↓` next row, `k` / `↑` previous row. The table
 * itself answers Enter / Space (open the drawer) and `→` / `←` (open / close the revision ribbon). Keys pressed
 * inside a control in the row (the revisions tag) are left alone. Listens on `root` (the element around the table).
 */
export function useTableKeys(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const onKey = (e: KeyboardEvent) => handleKey(e, el);
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [root]);
}
