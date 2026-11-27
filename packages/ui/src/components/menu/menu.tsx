import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { useSlidingHighlight } from '../../lib/use-sliding-highlight';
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
  /** Key hint at the row end. */
  shortcut?: string;
}

export interface MenuProps {
  /** Accessible name of the button, e.g. "Actions for i128" or "More". */
  label: string;
  items: readonly MenuItem[];
  /** Button content; default a chevron icon (the button is then icon-only and `label` is its name). */
  trigger?: ReactNode;
  /** Which edge of the button the menu lines up with. Default end. */
  align?: 'start' | 'end';
  triggerClassName?: string;
}

const EXIT_MS = 120;
const GAP = 4;

interface Place {
  top: number;
  left?: number;
  right?: number;
  /** Opens upwards when there is no room below. */
  up: boolean;
}

function placeOf(button: HTMLElement, align: 'start' | 'end', estimate: number): Place {
  const r = button.getBoundingClientRect();
  const up = r.bottom + GAP + estimate > window.innerHeight && r.top - GAP - estimate > 0;
  const top = up ? r.top - GAP : r.bottom + GAP;
  return align === 'end' ? { top, right: Math.max(8, window.innerWidth - r.right), up } : { top, left: Math.max(8, r.left), up };
}

function useOutside(open: boolean, close: () => void, inside: readonly RefObject<HTMLElement | null>[]) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => !inside.some((r) => r.current?.contains(e.target as Node)) && close();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', close);
    };
  }, [open, close, inside]);
}

/** Arrows, Home / End move the focus (and the one highlight); a letter jumps to the next item starting with it. */
function moveKey(e: KeyboardEvent<HTMLDivElement>, close: (refocus: boolean) => void) {
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')];
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === 'Escape' || e.key === 'Tab') {
    if (e.key === 'Escape') e.preventDefault();
    close(e.key === 'Escape');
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

interface PanelProps extends Pick<MenuProps, 'label' | 'items'> {
  place: Place;
  panel: RefObject<HTMLDivElement | null>;
  leaving: boolean;
  close: (refocus: boolean) => void;
}

function MenuPanel({ label, items, place, panel, leaving, close }: PanelProps) {
  const base = useId();
  const [active, setActive] = useState<string | null>(null);
  const highlight = useSlidingHighlight(panel, active);
  const style: CSSProperties = { top: place.top, left: place.left, right: place.right, ...(place.up ? { translate: '0 -100%' } : null) };
  return (
    <div ref={panel} role="menu" aria-label={label} tabIndex={-1} data-up={place.up || undefined} data-leaving={leaving || undefined} onKeyDown={(e) => moveKey(e, close)} onFocus={(e) => setActive(e.target.id || null)} style={style} className="ui-menu glass-overlay fixed z-60 min-w-44 rounded-xl p-1 text-fg shadow-overlay">
      <span ref={highlight} aria-hidden="true" className="ui-slide-hl" />
      {items.map((item) => (
        <button
          key={item.id}
          id={`${base}-${item.id}`}
          type="button"
          role="menuitem"
          tabIndex={-1}
          disabled={item.disabled}
          onPointerMove={(e) => e.currentTarget !== document.activeElement && e.currentTarget.focus()}
          onClick={() => {
            close(true);
            item.onSelect();
          }}
          className={cx(
            'ui-focus relative z-10 flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-md px-3 text-start text-sm font-medium outline-none disabled:cursor-not-allowed disabled:text-fg-disabled',
            item.tone === 'danger' && 'text-rejected',
          )}
        >
          {item.icon && <Icon name={item.icon} size={18} />}
          <span className="flex-1">{item.label}</span>
          {item.shortcut && <Kbd shortcut={item.shortcut} />}
        </button>
      ))}
    </div>
  );
}

/**
 * Menu button (WAI-ARIA menu pattern, v2-direction section 14.4.7): opens from its anchor side (scale 0.96 +
 * translateY 4 px, 180 ms in / 120 ms out), one highlight slides to the focused or hovered item (translateY 120 ms
 * quart) instead of per-item backgrounds. Arrows, Home / End and first letters move; Esc closes and refocuses the
 * button; Tab and a click outside close it. Portal + fixed position, so a table's scroll area never clips it.
 */
export function Menu({ label, items, trigger, align = 'end', triggerClassName }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place>({ top: 0, up: false });
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [inside] = useState(() => [button, panel] as const);
  const [dismiss] = useState(() => () => setOpen(false));
  const { mounted, leaving } = usePresence(open, EXIT_MS);
  useOutside(open, dismiss, inside);
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [open]);
  const toggle = () => {
    if (button.current) setPlace(placeOf(button.current, align, items.length * 44 + 8));
    setOpen((v) => !v);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  return (
    <>
      <button ref={button} type="button" aria-label={trigger ? undefined : label} aria-haspopup="menu" aria-expanded={open} onClick={toggle} className={triggerClassName ?? 'ui-focus ui-press ui-pop inline-grid size-11 cursor-pointer place-items-center rounded-full aria-expanded:bg-hover'}>
        {trigger ?? <Icon name="chevron-down" size={18} className="ui-nudge-down" />}
      </button>
      {mounted && createPortal(<MenuPanel label={label} items={items} place={place} panel={panel} leaving={leaving} close={close} />, document.body)}
    </>
  );
}
