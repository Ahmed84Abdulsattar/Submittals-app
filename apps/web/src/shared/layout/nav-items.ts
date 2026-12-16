import type { IconName } from '@innovo/ui';
import { t, type MessageKey } from '../i18n';

export type NavSectionId = 'overview' | 'submittals' | 'team' | 'manage';

export interface NavItem {
  href: string;
  /** i18n key, or a literal `label` for entries without a shared message. */
  labelKey?: MessageKey;
  label?: string;
  icon: IconName;
  section: NavSectionId;
  /**
   * A page reached from another one (Files from Import): it has no entry of its own in the side panel, its parent is
   * the highlighted entry there, and it stays in the command palette and the `g` shortcuts (ADR-0026).
   */
  parent?: string;
}

/**
 * Section order and labels of the side panel, by what people do (ADR-0026): see how things stand, work on the
 * submittals, share what the team knows, keep the app supplied and set up.
 */
export const NAV_SECTIONS: readonly { id: NavSectionId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'submittals', label: 'Submittals' },
  { id: 'team', label: 'Team' },
  { id: 'manage', label: 'Manage' },
];

/** Top-level screens. Order = panel order inside each section. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', labelKey: 'nav.dashboard', icon: 'dashboard', section: 'overview' },
  { href: '/progress', labelKey: 'nav.progress', icon: 'progress', section: 'overview' },
  { href: '/submittals', labelKey: 'nav.register', icon: 'register', section: 'submittals' },
  { href: '/look-ahead', label: 'Look-ahead', icon: 'calendar', section: 'submittals' },
  { href: '/updates', label: 'Updates', icon: 'history', section: 'submittals' },
  { href: '/packages', label: 'Packages', icon: 'packages', section: 'submittals' },
  { href: '/subcontractors', labelKey: 'nav.subcontractors', icon: 'subcontractors', section: 'submittals' },
  { href: '/issues', labelKey: 'nav.issues', icon: 'issues', section: 'team' },
  { href: '/lessons', label: 'Lessons learned', icon: 'lessons', section: 'team' },
  { href: '/ideas', label: 'Ideas', icon: 'pencil', section: 'team' },
  { href: '/import', labelKey: 'nav.import', icon: 'import', section: 'manage' },
];

/** Screens only administrators see (shown with users:manage; the API enforces each route too). */
export const ADMIN_NAV_ITEMS: readonly NavItem[] = [
  { href: '/month-end', label: 'Month-end', icon: 'lock', section: 'overview' },
  { href: '/import/files', label: 'Files', icon: 'table', section: 'manage', parent: '/import' },
  { href: '/users', labelKey: 'nav.users', icon: 'users', section: 'manage' },
  { href: '/projects', label: 'Projects', icon: 'layers', section: 'manage' },
];

/** The entries of the side panel: pages reached from another page are left out. */
export const panelItems = (items: readonly NavItem[]): NavItem[] => items.filter((item) => item.parent === undefined);

const matches = (href: string, pathname: string): boolean => pathname === href || pathname.startsWith(`${href}/`);

/** A project's dashboard `/projects/<code>` (its settings page, one level deeper, belongs to Projects). */
const isProjectDashboard = (pathname: string): boolean => /^\/projects\/[^/]+\/?$/.test(pathname);

/**
 * A link is active on its own route and on any route nested below it. The Dashboard is active on "/" and on a project's
 * dashboard, which is the same screen for one project; Projects is not. When a longer panel link also matches, the
 * longer one wins, so exactly one entry is highlighted.
 */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/' || isProjectDashboard(pathname);
  if (!matches(href, pathname)) return false;
  if (href === '/projects' && isProjectDashboard(pathname)) return false;
  const panel = panelItems([...NAV_ITEMS, ...ADMIN_NAV_ITEMS]);
  return !panel.some((o) => o.href.length > href.length && matches(o.href, pathname));
}

/** Visible text of a navigation entry. */
export const navLabel = (item: NavItem): string => (item.labelKey ? t(item.labelKey) : (item.label ?? item.href));
