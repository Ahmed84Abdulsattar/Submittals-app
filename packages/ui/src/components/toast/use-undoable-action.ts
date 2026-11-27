import { useCallback } from 'react';
import type { ToastCloseReason } from './toast-item';
import { useToast, type ToastApi } from './toast-provider';

export interface UndoableAction {
  /** Optimistic change, applied at once (row leaves the list, chip disappears, user shows as disabled). */
  apply: () => void;
  /** The real request (may return a promise), sent when the toast closes without Undo (timeout, dismiss, a 4th toast, page hide). */
  commit: () => unknown;
  /** Puts the optimistic change back: on Undo, and when the commit fails. */
  rollback: () => void;
  /** Toast text, e.g. "3 rows accepted". */
  title: string;
  description?: string;
  /** Default "Undo". */
  undoLabel?: string;
  /** Default 8000 ms (section 14.4.7: undo toasts 8 s). */
  duration?: number;
  /** Error toast when the commit fails (the change is rolled back first). Default "Could not save the change". */
  errorTitle?: string;
  errorDescription?: string;
  /** Called after the commit succeeds (e.g. invalidate queries). */
  onCommitted?: () => void;
}

export interface UndoHandle {
  /** Undo now (as the toast button does). */
  undo: () => void;
  /** Commit now and close the toast (e.g. before a navigation that needs the server state). */
  flush: () => void;
}

/** Commits still waiting for their toast: sent at once when the page is hidden or closed, so nothing is lost. */
const waiting = new Set<() => void>();
let listening = false;

function flushAll(): void {
  for (const commit of [...waiting]) commit();
}

function listen(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('pagehide', flushAll);
}

/** The two ways an action settles, each at most once: send the commit, or roll back. */
function settler(action: UndoableAction, toast: ToastApi) {
  let settled = false;
  const once = (fn: () => void) => () => {
    if (settled) return;
    settled = true;
    waiting.delete(send);
    fn();
  };
  const fail = () => {
    action.rollback();
    toast.show({ tone: 'error', title: action.errorTitle ?? 'Could not save the change', description: action.errorDescription ?? 'It has been undone.' });
  };
  const send = once(() => {
    Promise.resolve().then(action.commit).then(action.onCommitted, fail);
  });
  const undo = once(action.rollback);
  return { send, undo };
}

/**
 * Optimistic with undo instead of confirm (v2-direction section 14.5), for reversible actions only: apply at once,
 * show a toast with Undo for 8 s, commit when it closes, roll back on Undo. A failed commit rolls back and shows an
 * error toast. Each action settles exactly once. Needs `<ToastProvider>`.
 *
 *   const runUndoable = useUndoableAction();
 *   runUndoable({ apply: hide, rollback: show, commit: () => api.disableUser(id), title: 'User disabled' });
 */
export function useUndoableAction(): (action: UndoableAction) => UndoHandle {
  const toast = useToast();
  return useCallback(
    (action: UndoableAction) => {
      listen();
      const { send, undo } = settler(action, toast);
      action.apply();
      waiting.add(send);
      const id = toast.show({
        tone: 'success',
        title: action.title,
        description: action.description,
        duration: action.duration ?? 8000,
        // The toast closes itself with reason `action` after the click; onClose rolls back.
        action: { label: action.undoLabel ?? 'Undo', onClick: () => undefined },
        onClose: (reason: ToastCloseReason) => (reason === 'action' ? undo() : send()),
      });
      return {
        undo: () => {
          undo();
          toast.dismiss(id);
        },
        flush: () => toast.dismiss(id),
      };
    },
    [toast],
  );
}
