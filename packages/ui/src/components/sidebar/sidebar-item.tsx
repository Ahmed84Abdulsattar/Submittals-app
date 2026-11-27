import type { AnchorHTMLAttributes, ComponentType, ReactNode } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Tooltip } from '../tooltip/tooltip';
import { useSidebar } from './sidebar-context';

/** Anything that renders an anchor: "a" (default) or the router's Link. */
export type SidebarLinkComponent = ComponentType<
  AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }
>;

const Anchor: SidebarLinkComponent = ({ children, ...rest }) => <a {...rest}>{children}</a>;

/** Row height: the rail's density variable (40 / 36 px), 44 px elsewhere (the phone drawer). */
const ROW =
  'ui-focus ui-tint flex min-h-[var(--nav-row,2.75rem)] w-full items-center gap-3 overflow-hidden rounded-xl ps-3.5 pe-3 text-sm outline-none hover:bg-(--nav-hover) active:bg-white/14';

/** Icon (20 px, 1.5 px stroke) and a label that fades and slides 8 px when the rail changes. */
function RowContent({ icon, label }: { icon: IconName; label: string; active?: boolean }) {
  return (
    <>
      <Icon
        name={icon}
        size={20}
        strokeWidth={1.5}
        className="shrink-0"
      />
      <span className="ui-rail-label truncate">{label}</span>
    </>
  );
}

export interface SidebarItemProps {
  href: string;
  icon: IconName;
  label: string;
  /** This item is the current page: aqua pill, white semibold label, aria-current="page". */
  current?: boolean;
  /** Render the app's router Link instead of a plain anchor. */
  linkComponent?: SidebarLinkComponent;
}

/** A navigation link. In the rail the label stays in the accessible name and a tooltip opens at the inline end. */
export function SidebarItem({ href, icon, label, current, linkComponent }: SidebarItemProps) {
  const { collapsed, onNavigate } = useSidebar();
  const Link = linkComponent ?? Anchor;
  return (
    <li>
      <Tooltip content={label} placement="end" className="block" disabled={!collapsed}>
        <Link
          href={href}
          aria-current={current ? 'page' : undefined}
          aria-label={collapsed ? label : undefined}
          onClick={onNavigate}
          className={cx(ROW, current ? 'font-semibold text-(color:--nav-on-fg)' : 'text-(color:--nav-fg)')}
        >
          <RowContent icon={icon} label={label} active={current} />
        </Link>
      </Tooltip>
    </li>
  );
}

export interface SidebarButtonProps {
  icon: IconName;
  label: string;
  onClick: () => void;
  /** Toggle state for buttons such as the theme switch. */
  pressed?: boolean;
  /** Extra content after the label (e.g. the current theme name). */
  children?: ReactNode;
}

/** A button styled like an item, for the footer (theme toggle, user menu). */
export function SidebarButton({ icon, label, onClick, pressed, children }: SidebarButtonProps) {
  const { collapsed } = useSidebar();
  return (
    <Tooltip content={label} placement="end" className="block" disabled={!collapsed}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={pressed}
        className={cx(ROW, 'text-(color:--nav-fg)')}
      >
        <RowContent icon={icon} label={label} />
        {children}
      </button>
    </Tooltip>
  );
}

export interface SidebarSectionProps {
  /** Section name ("Overview", "Logs"). In the rail it becomes a thin divider and stays in the accessible tree. */
  label: string;
  children: ReactNode;
}

/** A labelled group of items. */
export function SidebarSection({ label, children }: SidebarSectionProps) {
  const { collapsed } = useSidebar();
  return (
    <section aria-label={label} className="mt-[var(--nav-section-gap,1rem)] first:mt-0">
      {collapsed ? (
        <hr aria-hidden="true" className="mx-3 mb-2 border-hero-line" />
      ) : (
        <h2 className="mb-1 ps-3.5 text-xs font-medium tracking-wide text-hero-muted uppercase">
          {label}
        </h2>
      )}
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{children}</ul>
    </section>
  );
}

export interface SidebarToggleProps {
  /** row (default): a full-width item with its label; icon: a 44 px icon button (the panel header). */
  variant?: 'row' | 'icon';
  collapseLabel?: string;
  expandLabel?: string;
}

const ICON_BUTTON =
  'ui-focus ui-press ui-pop relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/8 text-hero-fg outline-none before:absolute before:-inset-1 before:content-[""] hover:bg-white/14 active:bg-white/20';

/** Collapse / expand button: aria-expanded and aria-controls point at the navigation; `[` does the same from the keyboard. */
export function SidebarToggle({
  collapseLabel = 'Collapse navigation',
  expandLabel = 'Expand navigation',
  variant = 'row',
}: SidebarToggleProps) {
  const { collapsed, navId, setCollapsed } = useSidebar();
  const label = collapsed ? expandLabel : collapseLabel;
  return (
    <Tooltip
      content={label}
      placement="end"
      className={variant === 'icon' ? 'inline-flex' : 'block'}
      delay={300}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={!collapsed}
        aria-controls={navId}
        onClick={() => setCollapsed(!collapsed)}
        className={variant === 'icon' ? ICON_BUTTON : cx(ROW, 'text-(color:--nav-fg)')}
      >
        <Icon
          name={collapsed ? 'chevrons-right' : 'chevrons-left'}
          size={20}
          strokeWidth={1.5}
          className="shrink-0"
        />
        {variant === 'row' && (
          <span aria-hidden="true" className="ui-rail-label truncate">
            Collapse
          </span>
        )}
      </button>
    </Tooltip>
  );
}
