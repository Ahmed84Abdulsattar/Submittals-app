'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useUndoableAction, type UndoHandle } from '@innovo/ui';
import { reviewMessages as m } from '../messages';
import { useDecideRows } from './use-files';

export type Decision = 'ACCEPTED' | 'REJECTED';

/** Undo toasts stay 8 s (v4 §14.4.7); the request goes out when the toast closes. */
export const UNDO_TOAST_MS = 8000;

/** Rows decided in this session, hidden from the queue until the server list no longer has them. */
function useHidden() {
  const [hidden, setHidden] = useState<ReadonlyMap<string, Decision>>(new Map());
  const hide = useCallback((ids: readonly string[], d: Decision) => setHidden((h) => new Map([...h, ...ids.map((id) => [id, d] as const)])), []);
  const unhide = useCallback((ids: readonly string[]) => {
    setHidden((h) => new Map([...h].filter(([id]) => !ids.includes(id))));
  }, []);
  return { hidden, hide, unhide };
}

/** Leaving the page (client navigation, unmount) sends every waiting decision now; ui handles page hide itself. */
function useFlushOnLeave(handles: RefObject<Set<UndoHandle>>) {
  useEffect(() => {
    const open = handles.current;
    return () => [...open].forEach((h) => h.flush());
  }, [handles]);
}

/**
 * Keyboard triage with deferred commit (v4 §14.3, Rows to review), on the ui `useUndoableAction`: a decision hides
 * its rows at once and shows an "Accepted MAR!34 · Undo" toast. The request is sent when the toast closes (time-out or
 * dismiss) or at once when the page is left, so Undo never needs a server reversal. A failed request brings the rows
 * back with an error toast.
 */
export function useDeferredDecisions() {
  const undoable = useUndoableAction();
  const { mutateAsync } = useDecideRows();
  const { hidden, hide, unhide } = useHidden();
  const handles = useRef(new Set<UndoHandle>());
  useFlushOnLeave(handles);
  const run = (ids: readonly string[], decision: Decision, label: string) => {
    if (ids.length === 0) return;
    const handle = undoable({
      apply: () => hide(ids, decision),
      rollback: () => unhide(ids),
      commit: () => {
        handles.current.delete(handle);
        return mutateAsync({ decision, ids: [...ids] });
      },
      title: decision === 'ACCEPTED' ? m.acceptedLabel(label) : m.rejectedLabel(label),
      undoLabel: m.undo,
      duration: UNDO_TOAST_MS,
      errorTitle: m.failed,
    });
    handles.current.add(handle);
  };
  return { hidden, run };
}
