import { useEffect, useId, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { cx } from '../../lib/cx';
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
  // The drawer has its own title bar and no toggle: without a logo an empty head only pushed the last pages off a phone.
  const head = p.showToggle || Boolean(p.logo);
  return (
    <>
      {head && (
        <div
          data-nav-head=""
          className={cx(
            'flex h-[var(--nav-head,4rem)] shrink-0 items-center',
            p.collapsed ? 'justify-center' : 'justify-between ps-5 pe-2',
          )}
        >
          {!p.collapsed && p.logo}
          {p.showToggle && <SidebarToggle variant="icon" {...p.toggleLabels} />}
        </div>
      )}
      <nav
        ref={nav}
        id={p.navId}
        aria-label={p.label}
        // A thin native scrollbar shows that a short window holds more pages below.
        className="relative min-h-0 flex-1 overflow-y-auto px-3 py-2 [scrollbar-width:thin]"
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
 * Rail density (D56): the panel fits the usual window heights with no scrollbar. Rows are 40 px (36 px below 960 px of
 * window height, 32 px below 860 px) and the header, section gaps and footer tighten with them; the drawer has 40 px touch rows.
 */
// The two ranges never overlap: the order of the generated rules does not decide which one wins.
const RAIL_DENSITY = [
  '[--nav-row:2.5rem] [--nav-head:3.5rem] [--nav-section-gap:0.75rem] [--nav-foot-pad:0.75rem]',
  '[@media(min-height:861px)_and_(max-height:960px)]:[--nav-row:2.25rem] [@media(max-height:860px)]:[--nav-row:2rem] [@media(max-height:860px)]:[--nav-head:3rem]',
  '[@media(max-height:860px)]:[--nav-section-gap:0.25rem] [@media(max-height:860px)]:[--nav-foot-pad:0.5rem]',
].join(' ');

function Rail({ props, panel }: { props: SidebarProps; panel: ReactNode }) {
  const { collapsed, overlay, className } = props;
  const width = collapsed ? 'var(--nav-w-collapsed)' : 'var(--nav-w-expanded)';
  return (
    <div
      data-collapsed={collapsed}
      style={{ '--nav-w': width, inlineSize: width } as CSSProperties}
      className={cx(
        'glass-chrome-frame ui-on-dark relative isolate flex h-full flex-col text-hero-fg',
        RAIL_DENSITY,
        overlay && !collapsed && 'z-40 shadow-overlay',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="ui-rail-bg glass-chrome-fill absolute inset-y-0 start-0 -z-10 w-(--nav-w-expanded) overflow-hidden"
      />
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
      {/* 40 px rows and 8 px between groups: all 14 pages of an administrator fit a phone of 800 px and more. */}
      <div className="-mx-4 -my-4 flex min-h-full flex-col [--nav-row:2.5rem] [--nav-section-gap:0.5rem] sm:-mx-6">{panel}</div>
    </Drawer>
  );
}

/**
 * Side navigation. A full-height panel flush to the window edge, solid slate in both themes, no radius or outer
 * shadow; 248 px expanded / 72 px rail (the app offsets its content by the same width). The items fit the usual
 * windows; on a short one the list scrolls and shows a thin native scrollbar. Active item = a light row with a 3 px
 * aqua bar at the inline start. The rail background opens with clip-path, labels fade. A nav landmark with
 * aria-current links, a toggle with aria-expanded / aria-controls and the "[" shortcut.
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
