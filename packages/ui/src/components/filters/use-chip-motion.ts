import { useLayoutEffect, useRef, useState } from 'react';
import { canAnimate } from '../../lib/motion';
import type { FilterChip } from './filter-chip';

const EXIT_MS = 140;

export interface ShownChip {
  chip: FilterChip;
  leaving: boolean;
}

/**
 * Keeps a removed chip on screen for its 140 ms exit (the chips that stay slide with the shared `useFlip`). Without
 * animation (reduced motion, tests) chips simply appear and disappear.
 */
export function useChipMotion(chips: readonly FilterChip[]): ShownChip[] {
  const [leaving, setLeaving] = useState<readonly FilterChip[]>([]);
  const previous = useRef<readonly FilterChip[]>(chips);

  // Chips that were there and are gone: show them leaving for EXIT_MS.
  useLayoutEffect(() => {
    const gone = previous.current.filter((p) => !chips.some((c) => c.id === p.id));
    previous.current = chips;
    if (gone.length === 0 || !canAnimate()) return undefined;
    setLeaving((l) => [...l, ...gone]);
    const timer = setTimeout(
      () => setLeaving((l) => l.filter((x) => !gone.some((g) => g.id === x.id))),
      EXIT_MS,
    );
    return () => clearTimeout(timer);
  }, [chips]);

  return [
    ...chips.map((chip) => ({ chip, leaving: false })),
    ...leaving.filter((l) => !chips.some((c) => c.id === l.id)).map((chip) => ({ chip, leaving: true })),
  ];
}
