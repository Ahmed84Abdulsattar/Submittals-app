import { useLayoutEffect, useRef, useState } from 'react';
import { canAnimate } from '../../lib/motion';
import type { FilterChip } from './filter-chip';

const EXIT_MS = 140;
const FLIP_MS = 220;

export interface ShownChip {
  chip: FilterChip;
  leaving: boolean;
}

/** FLIP: after every render, chips that moved start from their old place (inverse transform) and slide to the new one. */
function useFlip() {
  const rects = useRef(new Map<string, DOMRect>());
  const nodes = useRef(new Map<string, HTMLElement>());
  useLayoutEffect(() => {
    if (!canAnimate()) return;
    for (const [id, node] of nodes.current) {
      const before = rects.current.get(id);
      const after = node.getBoundingClientRect();
      rects.current.set(id, after);
      if (!before) continue;
      const dx = Math.round(before.left - after.left);
      const dy = Math.round(before.top - after.top);
      if (dx === 0 && dy === 0) continue;
      node.style.transition = 'none';
      node.style.transform = `translate(${dx}px, ${dy}px)`;
      void node.offsetWidth;
      node.style.transition = `transform ${FLIP_MS}ms var(--ease-panel)`;
      node.style.transform = '';
      const clear = () => {
        node.style.transition = '';
        node.removeEventListener('transitionend', clear);
      };
      node.addEventListener('transitionend', clear);
    }
  });

  return { nodes, rects };
}

/**
 * Keeps a removed chip on screen for its 140 ms exit, and slides the chips that stay into their new place (FLIP:
 * measure, apply the inverse transform, release it). Transforms are removed at the end of every motion, so text
 * never rests on a GPU layer. Without animation (reduced motion, tests) chips simply appear and disappear.
 */
export function useChipMotion(chips: readonly FilterChip[]) {
  const [leaving, setLeaving] = useState<readonly FilterChip[]>([]);
  const previous = useRef<readonly FilterChip[]>(chips);
  const { nodes, rects } = useFlip();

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

  const shown: ShownChip[] = [
    ...chips.map((chip) => ({ chip, leaving: false })),
    ...leaving
      .filter((l) => !chips.some((c) => c.id === l.id))
      .map((chip) => ({ chip, leaving: true })),
  ];
  const register = (id: string) => (node: HTMLElement | null) => {
    if (node) nodes.current.set(id, node);
    else {
      nodes.current.delete(id);
      rects.current.delete(id);
    }
  };
  return { shown, register };
}
