import { useEffect, useId, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { cx } from '../../lib/cx';
import { RingsMark } from '../canvas/rings-mark';
import { Drawer } from '../drawer/drawer';
import { ActivePill } from './active-pill';
import { SidebarContext, type SidebarState } from './sidebar-context';
import { SidebarToggle, type SidebarToggleProps } from './sidebar-item';

export interface SidebarProps {
  /** Name of the navigation landmark (default "Main"). */
  label?: string;
  /** Controlled: the app persists it (cookie `innovo.nav`). Ignored by the drawer, which always shows full labels. */
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /**
   * rail (default): fixed column, 248 px expanded / 72 px collapsed; the app gives it a full-height parent.
   * drawer: phones; a 300 px panel (max 85 vw) from the inline start, opened with `open` / closed with `onClose`.
   */
  variant?: 'rail' | 'drawer';
  open?: boolean;
  onClose?: () => void;
  /** Title of the drawer dialog (default "Menu"). */
  drawerTitle?: string;
  /** Rail on tablets: while expanded it floats over the content with a shadow and collapses on Esc and on navigation. */
  overlay?: boolean;
  /** Logo (white). Shown only when expanded: its 80 px minimum width does not fit the rail. */
  logo?: ReactNode;
  /** Theme toggle, user menu: use `SidebarButton` or anything; read `useSidebar()` to adapt to the rail. */
  footer?: ReactNode;
  toggleLabels?: SidebarToggleProps;
  /** `SidebarSection`s. */
  children: ReactNode;
  className?: string;
}

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/** `[` toggles the rail when focus is not in a field; Esc collapses an overlaying rail. */
function useRailKeys(
  p: Pick<SidebarProps, 'collapsed' | 'onCollapsedChange' | 'overlay'>,
  on: boolean,
) {
  const { collapsed, onCollapsedChange, overlay } = p;
  useEffect(() => {
    if (!on) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '[' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target)) {
        onCollapsedChange(!collapsed);
      } else if (e.key === 'Escape' && overlay && !collapsed) {
        onCollapsedChange(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [on, collapsed, onCollapsedChange, overlay]);
}

interface PanelProps {
  navId: string;
  label: string;
  logo?: ReactNode;
  footer?: ReactNode;
  showToggle: boolean;
  toggleLabels?: SidebarToggleProps;
  collapsed: boolean;
  children: ReactNode;
}

/** Logo, navigation and footer: the same content in the rail and in the drawer. */
function Panel(p: PanelProps) {
  const nav = useRef<HTMLElement>(null);
  return (
    <>
      <div
        className={cx(
          'flex h-[var(--nav-head,4rem)] shrink-0 items-center',
          p.collapsed ? 'justify-center' : 'justify-between ps-5 pe-2',
        )}
      >
        {!p.collapsed && p.logo}
        {p.showToggle && <SidebarToggle variant="icon" {...p.toggleLabels} />}
      </div>
      <nav
        ref={nav}
        id={p.navId}
        aria-label={p.label}
        className="relative min-h-0 flex-1 overflow-y-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <ActivePill navRef={nav} />
        {p.children}
      </nav>
      <div className="flex shrink-0 flex-col gap-0.5 border-t border-hero-line px-3 py-[var(--nav-foot-pad,0.75rem)]">
        {p.footer}
      </div>
    </>
  );
}

/**
 * Rail density (D56): the panel fits the usual window heights with no scrollbar. Rows are 40 px (36 px below 760 px of
 * window height) and the header, section gaps and footer tighten with them; the drawer keeps 44 px touch rows.
 */
const RAIL_DENSITY = [
  '[--nav-row:2.5rem] [--nav-head:3.5rem] [--nav-section-gap:0.75rem] [--nav-foot-pad:0.75rem]',
  '[@media(max-height:760px)]:[--nav-row:2.25rem] [@media(max-height:760px)]:[--nav-head:3rem]',
  '[@media(max-height:760px)]:[--nav-section-gap:0.5rem] [@media(max-height:760px)]:[--nav-foot-pad:0.5rem]',
].join(' ');

function Rail({ props, panel }: { props: SidebarProps; panel: ReactNode }) {
  const { collapsed, overlay, className } = props;
  const width = collapsed ? 'var(--nav-w-collapsed)' : 'var(--nav-w-expanded)';
  return (
    <div
      data-collapsed={collapsed}
      style={{ '--nav-w': width, inlineSize: width } as CSSProperties}
      className={cx(
        'glass-chrome-frame ui-on-dark relative isolate m-3 flex h-[calc(100%-1.5rem)] flex-col rounded-2xl text-hero-fg',
        RAIL_DENSITY,
        overlay && !collapsed && 'z-40 shadow-overlay',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="ui-rail-bg glass-chrome-fill absolute inset-y-0 start-0 -z-10 w-(--nav-w-expanded) overflow-hidden"
      >
        <RingsMark size={320} className="absolute -bottom-32 -start-24 text-aqua opacity-[0.08]" />
      </div>
      {panel}
    </div>
  );
}

function DrawerNav({ props, panel }: { props: SidebarProps; panel: ReactNode }) {
  return (
    <Drawer
      open={Boolean(props.open)}
      onClose={props.onClose ?? (() => undefined)}
      side="start"
      surface="dark"
      title={props.drawerTitle ?? 'Menu'}
    >
      <div className="-mx-4 -my-4 flex min-h-full flex-col sm:-mx-6">{panel}</div>
    </Drawer>
  );
}

/**
 * Side navigation (docs/design/v2-direction.md sections 5 and 9.9). No visible scrollbar (D56): the items fit; a very
 * short window scrolls the list with the wheel, touch or keyboard, without a bar.: an inset floating glass panel, 12 px from the viewport edges, 24 px radius, smoked slate in both themes, 248 px expanded / 72 px rail (the app offsets its content by width + 24).
 * Active item = aqua pill (no side stripe). The rail background opens with clip-path (220 ms), labels fade and
 * slide. A nav landmark with aria-current links, a toggle with aria-expanded / aria-controls and the "[" shortcut.
 */
export function Sidebar(props: SidebarProps) {
  const { variant = 'rail', collapsed, onCollapsedChange, overlay } = props;
  const navId = useId();
  const drawer = variant === 'drawer';
  const rail = drawer ? false : collapsed;
  useRailKeys({ collapsed, onCollapsedChange, overlay }, !drawer);
  const { onClose } = props;
  const state = useMemo<SidebarState>(() => {
    const onNavigate = drawer ? onClose : overlay ? () => onCollapsedChange(true) : undefined;
    return { collapsed: rail, navId, setCollapsed: onCollapsedChange, onNavigate };
  }, [rail, navId, onCollapsedChange, drawer, onClose, overlay]);
  const panel = (
    <Panel
      {...{ navId, label: props.label ?? 'Main', logo: props.logo, footer: props.footer }}
      {...{ showToggle: !drawer, toggleLabels: props.toggleLabels, collapsed: rail }}
    >
      {props.children}
    </Panel>
  );
  return (
    <SidebarContext.Provider value={state}>
      {drawer ? <DrawerNav props={props} panel={panel} /> : <Rail props={props} panel={panel} />}
    </SidebarContext.Provider>
  );
}
