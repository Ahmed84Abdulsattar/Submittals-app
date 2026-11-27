import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { canAnimate, canAnimateRich } from '../../lib/motion';
import { useFlip } from '../../lib/use-flip';
import { ToastItem, type ToastCloseReason, type ToastData, type ToastOptions } from './toast-item';
import { useDocumentHidden } from './use-toast-timer';

export interface ToastApi {
  /** Shows a toast and returns its id. */
  show: (options: ToastOptions) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
/** Section 14.4.7: a stack of at most 3. */
const MAX_VISIBLE = 3;
/** Exit: translateX(100%) + fade, 200 ms --ease-exit (toast.css). */
const EXIT_MS = 200;
let seq = 0; // crypto.randomUUID needs a secure context, which on-prem http deployments lack

export interface ToastProviderProps {
  children: ReactNode;
  /** Accessible name of the notification region. */
  regionLabel?: string;
  dismissLabel?: string;
}

interface Entry {
  data: ToastData;
  leaving: boolean;
}

function useToastState() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const current = useRef<Entry[]>([]);
  const closed = useRef(new Set<string>());
  const commit = useCallback((next: (all: Entry[]) => Entry[]) => {
    current.current = next(current.current);
    setEntries(current.current);
  }, []);
  const close = useCallback(
    (id: string, reason: ToastCloseReason) => {
      if (closed.current.has(id)) return;
      closed.current.add(id);
      current.current.find((e) => e.data.id === id)?.data.onClose?.(reason);
      if (!canAnimate()) return commit((all) => all.filter((e) => e.data.id !== id));
      commit((all) => all.map((e) => (e.data.id === id ? { ...e, leaving: true } : e)));
      window.setTimeout(() => commit((all) => all.filter((e) => e.data.id !== id)), EXIT_MS);
    },
    [commit],
  );
  const show = useCallback(
    (options: ToastOptions) => {
      seq += 1;
      const id = `toast-${seq}`;
      commit((all) => [...all, { data: { ...options, id }, leaving: false }]);
      // A fourth toast closes the oldest (its onClose still runs, so a deferred commit is sent).
      const live = current.current.filter((e) => !e.leaving);
      for (const old of live.slice(0, Math.max(0, live.length - MAX_VISIBLE))) close(old.data.id, 'timeout');
      return id;
    },
    [commit, close],
  );
  return { entries, show, close };
}

/** Wrap the app once. Toasts stack at the bottom inline-end corner (full width at 360px). */
export function ToastProvider({ children, regionLabel = 'Notifications', dismissLabel = 'Dismiss notification' }: ToastProviderProps) {
  const { entries, show, close } = useToastState();
  const [expanded, setExpanded] = useState(false);
  const hidden = useDocumentHidden();
  const region = useRef<HTMLElement>(null);
  useFlip(region, { duration: 320 });
  const api = useMemo(() => ({ show, dismiss: (id: string) => close(id, 'dismiss') }), [show, close]);
  const live = entries.filter((e) => !e.leaving);
  const stacked = !expanded && canAnimateRich();
  return (
    <ToastContext.Provider value={api}>
      {children}
      <section
        ref={region}
        aria-label={regionLabel}
        data-stacked={stacked || undefined}
        onPointerEnter={() => setExpanded(true)}
        onPointerLeave={() => setExpanded(false)}
        onFocus={() => setExpanded(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setExpanded(false)}
        className="ui-toast-region pointer-events-none fixed inset-x-4 bottom-4 z-60 sm:inset-x-auto sm:inset-e-4 sm:w-96"
      >
        {entries.map((e) => (
          <ToastItem
            key={e.data.id}
            toast={e.data}
            depth={e.leaving ? 0 : live.length - 1 - live.indexOf(e)}
            leaving={e.leaving}
            paused={expanded || hidden}
            onClose={close}
            dismissLabel={dismissLabel}
          />
        ))}
      </section>
    </ToastContext.Provider>
  );
}

/** Returns { show, dismiss }. Must be used under <ToastProvider>. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>');
  return api;
}
