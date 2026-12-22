import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { layerStyle, useAnchoredLayer, type LayerPlace } from '../../lib/use-anchored-layer';
import { useDismiss } from '../../lib/use-dismiss';
import { useSlidingHighlight } from '../../lib/use-sliding-highlight';
import { Spinner } from '../feedback/spinner';
import { Kbd } from '../kbd/kbd';
import { usePresence } from '../overlay/dialog-motion';

export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName;
  onSelect: () => void;
  /** Destructive entry (Delete file): rejected-colour text. */
  tone?: 'default' | 'danger';
  disabled?: boolean;
  /**
   * The server action this entry started is still running: a spinner at the row end, aria-busy, and choosing it again
   * does nothing (it stays focusable, so the busy state is read out).
   */
  loading?: boolean;
  /** A line above it sets the entry apart from the ones before. */
  separated?: boolean;
  /** Key hint at the row end. */
  shortcut?: string;
}

export interface MenuProps {
  /** Accessible name of the button, e.g. "Actions for i128" or "More". */
  label: string;
  items: readonly MenuItem[];
  /** Button content: a text, which is then the button's name, or a drawing (default a chevron), which `label` names. */
  trigger?: ReactNode;
  /** Shown on hover of the button. */
  title?: string;
  /** The menu's last line, e.g. why an action is missing; read out when the menu opens. */
  note?: string;
  /** Which edge of the button the menu lines up with. Default end. */
  align?: 'start' | 'end';
  triggerClassName?: string;
  /** Replaces the look of the panel (width, corners, surface). */
  panelClassName?: string;
}

const EXIT_MS = 120;
const PANEL = 'glass-overlay min-w-44 rounded-xl p-1 font-medium shadow-overlay';

/** Height of an item, the panel's padding and a note of four lines: enough to know on which side it fits. */
const heightOf = (items: number, note: boolean): number => items * 44 + 8 + (note ? 96 : 0);

/** Arrows, Home / End move the focus (and the one highlight); a letter jumps to the next item starting with it. */
function moveKey(e: KeyboardEvent<HTMLDivElement>, close: (refocus: boolean) => void) {
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')];
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === 'Escape' || e.key === 'Tab') {
    if (e.key === 'Escape') {
      e.preventDefault();
      // The menu closes, not the drawer or dialog around it.
      e.stopPropagation();
    }
    // Both give the focus back to the button: the browser's Tab then moves on from there, not from the end of the page
    // where the panel is drawn.
    close(true);
    return;
  }
  const jumps: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 };
  let next = jumps[e.key];
  if (next === undefined && e.key.length === 1 && /\S/.test(e.key)) {
    const order = [...items.slice(at + 1), ...items.slice(0, at + 1)];
    const hit = order.find((b) => b.textContent?.trim().toLowerCase().startsWith(e.key.toLowerCase()));
    next = hit ? items.indexOf(hit) : undefined;
  }
  if (next === undefined) return;
  e.preventDefault();
  items[(next + items.length) % items.length]?.focus();
}

interface PanelProps extends Pick<MenuProps, 'label' | 'items' | 'note' | 'panelClassName'> {
  place: LayerPlace;
  panel: RefObject<HTMLDivElement | null>;
  leaving: boolean;
  close: (refocus: boolean) => void;
}

function MenuEntry({ id, item, close }: { id: string; item: MenuItem; close: (refocus: boolean) => void }) {
  return (
    <button
      id={id}
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={item.disabled}
      aria-disabled={item.loading || undefined}
      aria-busy={item.loading || undefined}
      onPointerMove={(e) => e.currentTarget !== document.activeElement && e.currentTarget.focus()}
      onClick={() => {
        if (item.loading) return;
        close(true);
        item.onSelect();
      }}
      className={cx(
        'ui-focus relative z-10 flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-md px-3 text-start text-sm outline-none disabled:cursor-not-allowed disabled:text-fg-disabled aria-busy:cursor-progress',
        item.tone === 'danger' && 'text-rejected',
        item.separated && 'mt-1 border-t border-row pt-1',
      )}
    >
      {item.icon && <Icon name={item.icon} size={18} />}
      <span className="flex-1">{item.label}</span>
      {item.loading ? <Spinner size={16} label="" /> : item.shortcut && <Kbd shortcut={item.shortcut} />}
    </button>
  );
}

function MenuPanel({ label, items, note, place, panel, leaving, panelClassName = PANEL, close }: PanelProps) {
  const base = useId();
  const [active, setActive] = useState<string | null>(null);
  const highlight = useSlidingHighlight(panel, active);
  return (
    <div
      ref={panel}
      role="menu"
      aria-label={label}
      aria-describedby={note === undefined ? undefined : `${base}-note`}
      tabIndex={-1}
      data-up={place.up || undefined}
      data-leaving={leaving || undefined}
      onKeyDown={(e) => moveKey(e, close)}
      // React passes the clicks of a portal on to the row the button stands in, which would open it.
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => setActive(e.target.id || null)}
      style={layerStyle(place)}
      className={cx('ui-menu fixed z-60 text-fg', panelClassName)}
    >
      <span ref={highlight} aria-hidden="true" className="ui-slide-hl" />
      {items.map((item) => (
        <MenuEntry key={item.id} id={`${base}-${item.id}`} item={item} close={close} />
      ))}
      {note !== undefined && (
        <p id={`${base}-note`} className="m-0 mt-1 max-w-56 border-t border-row px-3 py-2 text-caption font-normal text-fg-muted">
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * Menu button (WAI-ARIA menu pattern, v2-direction section 14.4.7): opens from its anchor side (scale 0.96 +
 * translateY 4 px, 180 ms in / 120 ms out), one highlight slides to the focused or hovered item (translateY 120 ms
 * quart) instead of per-item backgrounds. Arrows, Home / End and first letters move; Esc closes and refocuses the
 * button; Tab and a click outside close it. Portal + fixed position, so a table's scroll area never clips it; it follows its
 * button while the page scrolls.
 */
export function Menu({ label, items, trigger, title, note, align = 'end', triggerClassName, panelClassName }: MenuProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = () => setOpen(false);
  const { place, measure } = useAnchoredLayer(open, button, { align, need: heightOf(items.length, note !== undefined) }, dismiss);
  const { mounted, leaving } = usePresence(open, EXIT_MS);
  useDismiss(open, dismiss, button, panel);
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [open]);
  const toggle = () => {
    measure();
    setOpen((v) => !v);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  return (
    <>
      <button ref={button} type="button" aria-label={typeof trigger === 'string' ? undefined : label} title={title} aria-haspopup="menu" aria-expanded={open} onClick={toggle} className={triggerClassName ?? 'ui-focus ui-press ui-pop inline-grid size-11 cursor-pointer place-items-center rounded-md aria-expanded:bg-hover'}>
        {trigger ?? <Icon name="chevron-down" size={18} className="ui-nudge-down" />}
      </button>
      {mounted && place && createPortal(<MenuPanel label={label} items={items} note={note} place={place} panel={panel} leaving={leaving} panelClassName={panelClassName} close={close} />, document.body)}
    </>
  );
}
