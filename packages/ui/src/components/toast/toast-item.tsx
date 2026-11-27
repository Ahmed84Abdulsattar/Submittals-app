import { type CSSProperties } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { useSwipe } from '../../lib/use-swipe';
import { useToastTimer } from './use-toast-timer';

export type ToastTone = 'success' | 'error' | 'info';

/** Why a toast closed: the deferred-commit pattern (review triage) sends the request on anything but `action`. */
export type ToastCloseReason = 'timeout' | 'dismiss' | 'action';

export interface ToastAction {
  /** e.g. "Undo". */
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Milliseconds before it closes itself; 0 keeps it until dismissed. Default 6000, with an action 8000, errors 10000. */
  duration?: number;
  /** One action, typically Undo (section 14.5: optimistic with undo instead of confirm). */
  action?: ToastAction;
  /** Runs once when the toast closes, with the reason. */
  onClose?: (reason: ToastCloseReason) => void;
}

export interface ToastData extends ToastOptions {
  id: string;
}

/** Overlay glass (85 % fill, readable over any content) with a tone-coloured ring and icon. */
const looks: Record<ToastTone, { icon: IconName; border: string }> = {
  success: { icon: 'check-circle', border: 'ring-approved' },
  error: { icon: 'alert', border: 'ring-rejected' },
  info: { icon: 'info', border: 'ring-review' },
};

export function toastDuration(t: ToastOptions): number {
  if (t.duration !== undefined) return t.duration;
  if (t.tone === 'error') return 10000;
  return t.action ? 8000 : 6000;
}

interface ToastItemProps {
  toast: ToastData;
  /** 0 = newest; older toasts sit behind it in the collapsed stack. */
  depth: number;
  leaving: boolean;
  /** Hover or focus on the stack, or a hidden tab: every timer pauses. */
  paused: boolean;
  onClose: (id: string, reason: ToastCloseReason) => void;
  dismissLabel: string;
}

function Hairline({ duration, paused }: { duration: number; paused: boolean }) {
  if (duration === 0) return null;
  const style = { animationDuration: `${duration}ms`, animationPlayState: paused ? 'paused' : 'running' };
  return <span aria-hidden="true" className="ui-toast-timer" style={style} />;
}

/** The toast's one action (Undo): a tertiary pill; running it closes the toast with reason `action`. */
function ActionButton({ action, onDone }: { action: ToastAction; onDone: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        action.onClick();
        onDone();
      }}
      className="ui-focus ui-press ui-raise -my-1 inline-flex min-h-9 shrink-0 cursor-pointer items-center rounded-full border border-edge-tint bg-tint px-3 text-sm font-semibold hover:bg-tint-hover active:bg-tint-press"
    >
      {action.label}
    </button>
  );
}

/** One toast: enters from the bottom end, shows its timer as a shrinking hairline, swipes away on touch. */
export function ToastItem({ toast, depth, leaving, paused, onClose, dismissLabel }: ToastItemProps) {
  const tone = toast.tone ?? 'info';
  const duration = toastDuration(toast);
  useToastTimer(duration, paused || leaving, () => onClose(toast.id, 'timeout'));
  const swipe = useSwipe({ axis: 'x', distance: 0.4, velocity: 0.11, onDismiss: () => onClose(toast.id, 'dismiss') });
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-flip-key={toast.id}
      data-leaving={leaving || undefined}
      style={{ '--depth': depth } as CSSProperties}
      className={cx('ui-toast pointer-events-auto flex items-start gap-3 glass-overlay rounded-xl p-3 text-fg ring-2', looks[tone].border)}
      {...swipe}
    >
      <Icon name={looks[tone].icon} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{toast.title}</p>
        {toast.description && <p className="mt-0.5 text-sm text-fg-muted">{toast.description}</p>}
      </div>
      {toast.action && <ActionButton action={toast.action} onDone={() => onClose(toast.id, 'action')} />}
      <button
        type="button"
        aria-label={dismissLabel}
        onClick={() => onClose(toast.id, 'dismiss')}
        className="ui-focus ui-press ui-pop -m-1 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-tint-hover active:bg-tint-press"
      >
        <Icon name="x" size={20} />
      </button>
      <Hairline duration={duration} paused={paused || leaving} />
    </div>
  );
}
