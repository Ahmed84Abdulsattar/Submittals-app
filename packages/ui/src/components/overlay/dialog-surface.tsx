import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { useFocusTrap } from '../../lib/use-focus-trap';
import { useSwipe } from '../../lib/use-swipe';
import { EXIT_MS, useHeightFlip, usePresence, useTriggerOrigin } from './dialog-motion';

export interface DialogSurfaceProps {
  open: boolean;
  onClose: () => void;
  /** Dialog heading; also its accessible name. */
  title: string;
  description?: string;
  /** Sticky footer (actions). */
  footer?: ReactNode;
  children?: ReactNode;
  /** center = modal, end = drawer docked to the inline-end edge, start = drawer at the inline-start edge (navigation). */
  placement: 'center' | 'end' | 'start';
  /** dark = slate panel (the navigation drawer); default follows the theme. */
  surface?: 'default' | 'dark';
  /** Max width class, e.g. "max-w-md". */
  widthClass: string;
  closeLabel?: string;
  /** Close when the scrim is clicked. Default true. */
  closeOnScrim?: boolean;
  /** Close on Escape. Default true. */
  closeOnEsc?: boolean;
  /**
   * A request started from this dialog is running (pass the mutation's isPending). While busy the dialog cannot be
   * closed (no Escape, scrim, close button or sheet swipe) and the panel is aria-busy: closing it would drop the
   * request's success handling (toast, follow-up navigation).
   */
  busy?: boolean;
}

function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active]);
}

interface DialogHeaderProps {
  title: string;
  idBase: string;
  description?: string;
  closeLabel?: string;
  onClose: () => void;
  busy?: boolean;
}

function DialogHeader({
  title,
  idBase,
  description,
  closeLabel = 'Close',
  onClose,
  busy,
}: DialogHeaderProps) {
  return (
    <header className="flex items-start justify-between gap-3 border-b border-row p-4 sm:px-6">
      <div className="min-w-0">
        <h2 id={`${idBase}-title`} className="text-xl font-semibold wrap-anywhere">
          {title}
        </h2>
        {description && (
          <p id={`${idBase}-desc`} className="mt-1 text-sm text-fg-muted text-pretty">
            {description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={busy ? undefined : onClose}
        aria-label={closeLabel}
        aria-disabled={busy || undefined}
        className="ui-focus ui-press ui-pop -m-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-tint-hover active:bg-tint-press aria-disabled:cursor-not-allowed aria-disabled:opacity-(--opacity-disabled)"
      >
        <Icon name="x" />
      </button>
    </header>
  );
}

function DialogBody({ children, footer }: { children?: ReactNode; footer?: ReactNode }) {
  return (
    <>
      <div data-dialog-body className="min-h-0 flex-1 overflow-y-auto p-4 sm:px-6">{children}</div>
      {footer && (
        <footer className="flex flex-wrap justify-end gap-2 border-t border-row p-4 sm:px-6">
          {footer}
        </footer>
      )}
    </>
  );
}

/** Focus trap, Escape and page scroll lock for an open dialog. Returns the ref for the panel. */
function useDialogBehaviour(open: boolean, onClose: () => void, closeOnEsc: boolean, center: boolean) {
  const panel = useRef<HTMLDivElement>(null);
  useTriggerOrigin(panel, open && center);
  useFocusTrap(panel, open, closeOnEsc ? onClose : undefined);
  useScrollLock(open);
  useHeightFlip(panel, open && center);
  return panel;
}

type Placement = DialogSurfaceProps['placement'];

const backdropClass = (placement: Placement) =>
  cx(
    'fixed inset-0 z-50 flex',
    placement === 'end' && 'justify-end',
    placement === 'start' && 'justify-start',
    placement === 'center' && 'items-center justify-center p-4',
  );

/**
 * The panel never sits inside a fading layer: the scrim fades on its own sibling layer, and the panel's own opacity
 * lands in 120 ms (dialogs) or is not animated at all (drawers), so page text never shows through it (2-drop-zone).
 */
function panelClass(placement: Placement, dark: boolean, widthClass: string) {
  return cx(
    'relative flex max-h-full w-full flex-col shadow-overlay outline-none',
    dark ? 'glass-chrome ui-on-dark text-hero-fg' : 'glass-overlay text-fg',
    widthClass,
    placement === 'end' && 'ui-drawer-in ui-sheet h-full rounded-s-xl',
    placement === 'start' && 'ui-drawer-in h-full rounded-e-xl',
    placement === 'center' && 'ui-dialog-in rounded-xl',
  );
}

const panelStyle = (placement: Placement): CSSProperties | undefined =>
  placement === 'start' ? ({ '--ui-drawer-from': '-100%' } as CSSProperties) : undefined;

/** Bottom-sheet handle (< 768 px): drag down to close (beyond 30 % or faster than 0.4 px/ms), 0.3 resistance upwards. */
function SheetHandle(p: { panel: () => HTMLElement | null; onClose: () => void; locked: boolean }) {
  const swipe = useSwipe({ axis: 'y', distance: 0.3, velocity: 0.4, resistance: 0.3, target: p.panel, onDismiss: p.onClose });
  return (
    <div aria-hidden="true" className="flex justify-center pt-2 md:hidden" style={{ touchAction: 'none' }} {...(p.locked ? {} : swipe)}>
      <span className="h-1 w-10 rounded-full bg-tint-press" />
    </div>
  );
}

/** Shared modal behaviour for Modal and Drawer: portal, scrim, focus trap, Esc, scroll lock, enter and exit motion. */
export function DialogSurface(props: DialogSurfaceProps) {
  const { open, onClose, description, footer, children, placement, widthClass } = props;
  const dark = props.surface === 'dark';
  const busy = props.busy === true;
  const closeOnScrim = props.closeOnScrim !== false && !busy;
  const closeOnEsc = props.closeOnEsc !== false && !busy;
  const { mounted, leaving } = usePresence(open, EXIT_MS[placement]);
  const panel = useDialogBehaviour(open, onClose, closeOnEsc, placement === 'center');
  const base = useId();
  if (!mounted) return null;

  return createPortal(
    <div
      className={backdropClass(placement)}
      role="presentation"
      onMouseDown={(e) => closeOnScrim && !leaving && e.target === e.currentTarget && onClose()}
    >
      <div aria-hidden="true" data-leaving={leaving || undefined} className="ui-scrim" onMouseDown={() => closeOnScrim && !leaving && onClose()} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${base}-title`}
        aria-describedby={description ? `${base}-desc` : undefined}
        aria-busy={busy || undefined}
        tabIndex={-1}
        data-leaving={leaving || undefined}
        className={panelClass(placement, dark, widthClass)}
        style={panelStyle(placement)}
      >
        {placement === 'end' && <SheetHandle panel={() => panel.current} onClose={onClose} locked={busy} />}
        <DialogHeader {...props} idBase={base} />
        <DialogBody footer={footer}>{children}</DialogBody>
      </div>
    </div>,
    document.body,
  );
}
