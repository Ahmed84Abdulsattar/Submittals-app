'use client';

import { useState, type RefObject } from 'react';
import { useShortcut } from '@innovo/ui';
import type { Decision } from './use-deferred-decisions';
import { reviewMessages as m } from '../messages';

interface Options<Row extends { id: string }> {
  rows: readonly Row[];
  enabled: boolean;
  /** The triage surface: arrow keys answer only while the focus is inside it (they scroll the page otherwise). */
  scope: RefObject<HTMLElement | null>;
  decide: (row: Row, decision: Decision) => void;
  toggle: (id: string) => void;
}

/** Index of the row `step` away from the cursor; the first row when there is no cursor yet. */
export function stepCursor(
  ids: readonly string[],
  cursor: string | null,
  step: 1 | -1,
): string | null {
  if (ids.length === 0) return null;
  const at = cursor === null ? -1 : ids.indexOf(cursor);
  if (at === -1) return ids[0] ?? null;
  return ids[Math.min(ids.length - 1, Math.max(0, at + step))] ?? null;
}

const scrollToRow = (scope: HTMLElement | null, id: string | null) => {
  if (!scope || id === null) return;
  const row = [...scope.querySelectorAll<HTMLElement>('[data-flip-key]')].find(
    (el) => el.dataset.flipKey === id,
  );
  row?.scrollIntoView?.({ block: 'nearest' });
};

/**
 * Keyboard triage (v4 §14.3): `j` / `k` (or Down / Up inside the queue) move the cursor row, `a` accepts it, `r`
 * rejects it, `x` selects it. A decided row leaves the list, so the cursor stays on the row that takes its place.
 */
export function useTriageKeys<Row extends { id: string }>({
  rows,
  enabled,
  scope,
  decide,
  toggle,
}: Options<Row>) {
  const [state, setState] = useState<{ id: string | null; index: number }>({ id: null, index: 0 });
  const ids = rows.map((r) => r.id);
  // The cursor row left (decided, paged): the cursor stays at its position, on the row now there.
  const cursor =
    state.id !== null && !ids.includes(state.id)
      ? (ids[Math.min(state.index, ids.length - 1)] ?? null)
      : state.id;
  const setCursor = (id: string | null) =>
    setState({ id, index: id === null ? 0 : Math.max(0, ids.indexOf(id)) });
  const move = (step: 1 | -1) => {
    const next = stepCursor(ids, cursor, step);
    setCursor(next);
    scrollToRow(scope.current, next);
  };
  const current = rows.find((r) => r.id === cursor);
  const on = { enabled, group: m.keys.group };
  useShortcut('j', () => move(1), { ...on, description: m.keys.next });
  useShortcut('k', () => move(-1), { ...on, description: m.keys.previous });
  useShortcut('down', () => move(1), { enabled, scope });
  useShortcut('up', () => move(-1), { enabled, scope });
  useShortcut('a', () => current && decide(current, 'ACCEPTED'), {
    ...on,
    description: m.keys.accept,
  });
  useShortcut('r', () => current && decide(current, 'REJECTED'), {
    ...on,
    description: m.keys.reject,
  });
  useShortcut('x', () => current && toggle(current.id), { ...on, description: m.keys.select });
  return { cursor, setCursor };
}
