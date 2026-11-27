'use client';

import { useState } from 'react';

export interface Kept<T> {
  /** The current value, or the last one shown while the next one loads (undefined before the first). */
  value: T | undefined;
  /** True while `value` is the previous one (a project or filter switch is loading): dim it and mark it busy. */
  stale: boolean;
}

const sameItems = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((item, i) => Object.is(item, b[i]));

/**
 * D55: keeps what is on screen until the next answer is there, across query keys and hooks (TanStack's
 * `keepPreviousData` only works within one query observer; a switch from All projects to one project, or between
 * queries of different shapes, has none). `current` is undefined while loading; `parts` are the answers it is made of
 * (query data, stable until they change), so a new combination is remembered once, not on every render.
 */
export function useKept<T>(current: T | undefined, parts: readonly unknown[]): Kept<T> {
  const [kept, setKept] = useState<{ value: T; parts: readonly unknown[] } | null>(null);
  if (current !== undefined && (kept === null || !sameItems(kept.parts, parts))) setKept({ value: current, parts });
  if (current !== undefined) return { value: current, stale: false };
  return { value: kept?.value, stale: kept !== null };
}
