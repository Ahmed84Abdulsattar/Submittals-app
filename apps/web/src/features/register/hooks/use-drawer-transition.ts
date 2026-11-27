'use client';

import { useViewTransition, type SharedElements } from '@innovo/ui';
import { useCallback } from 'react';
import { flushSync } from 'react-dom';

/** An attribute selector for an id (ids never hold quotes, but a stray one must not break the selector). */
const attr = (name: string, id: string): string => `[${name}="${id.replace(/["\\]/g, '')}"]`;

/** The Ref text and status chip of a register row. */
export function rowElements(id: string): SharedElements {
  return {
    ref: document.querySelector(attr('data-vt-ref', id)),
    status: document.querySelector(attr('data-vt-status', id)),
  };
}

/** The drawer title (the Ref) and the status chip of its head. */
export function drawerElements(id: string): SharedElements {
  const status = document.querySelector(attr('data-vt-status-target', id));
  return { ref: status?.closest('[role="dialog"]')?.querySelector('h2'), status };
}

interface DrawerTransitionInput {
  openId: string | null;
  open: (id: string) => void;
  close: () => void;
}

/**
 * Row ↔ drawer continuity (v2-direction 14.3, 14.4.3): the Ref and status chip of the clicked row morph into the
 * drawer head while the drawer slides in; closing sends them back to the row. When the row is not on screen (paged,
 * filtered away) or the browser has no View Transitions, the drawer simply slides and the row keeps its selected tint.
 */
export function useDrawerTransition({ openId, open, close }: DrawerTransitionInput) {
  const run = useViewTransition();
  const openRow = useCallback(
    (id: string) => {
      if (openId !== null) {
        open(id);
        return;
      }
      void run(() => flushSync(() => open(id)), { from: rowElements(id), to: () => drawerElements(id) });
    },
    [openId, open, run],
  );
  const closeDrawer = useCallback(() => {
    if (openId === null) return;
    const id = openId;
    void run(() => flushSync(() => close()), { from: drawerElements(id), to: () => rowElements(id) });
  }, [openId, close, run]);
  return { openRow, closeDrawer };
}
