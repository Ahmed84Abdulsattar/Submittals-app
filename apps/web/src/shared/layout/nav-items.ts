import type { Permission } from '@innovo/contracts';
import type { IconName } from '@innovo/ui';
import { t, type MessageKey } from '../i18n';

export type NavSectionId = 'home' | 'submittals' | 'reports' | 'team' | 'admin';

export interface NavItem {
  href: string;
  /** i18n key, or a literal `label` for entries without a shared message. */
  labelKey?: MessageKey;
  label?: string;
  icon: IconName;
  section: NavSectionId;
  /**
   * A page reached from another one (Files from Import and sync): it has no entry of its own in the side panel, its
   * parent is the highlighted entry there, and it stays in the command palette and the `g` shortcuts (ADR-0026).
   */
  parent?: string;
  /** Who has something to do there: any one of these permissions. Absent = everybody who is signed in. */
  needs?: readonly Permission[];
  /** Administrators only (shown with users:manage; the API enforces each route too). */
  admin?: true;
}

/**
 * Section order and labels of the side panel, by what people do (ADR-0026): the dashboard on its own (no label), work
 * on the submittals, read the reports, share what the team knows, keep the app supplied and set up. Sentence case.
 */
export const NAV_SECTIONS: readonly { id: NavSectionId; label: string }[] = [
  { id: 'home', label: '' },
  { id: 'submittals', label: 'Submittals' },
  { id: 'reports', label: 'Reports' },
  { id: 'team', label: 'Team' },
  { id: 'admin', label: 'Admin' },
];

/** Whoever can upload a log or manage the files has something to do on the Import and sync page. */
export const IMPORT_PERMISSIONS: readonly Permission[] = ['sync:run', 'legacy:import', 'sync:manage'];

/** Every screen, in panel order inside each section. Each page's h1 is its label here. */
const ALL_NAV_ITEMS: readonly NavItem[] = [
  { href: '/', labelKey: 'nav.dashboard', icon: 'dashboard', section: 'home' },
  { href: '/submittals', labelKey: 'nav.register', icon: 'register', section: 'submittals' },
  { href: '/look-ahead', label: 'Look-ahead', icon: 'calendar', section: 'submittals' },
  { href: '/packages', label: 'Packages', icon: 'packages', section: 'submittals' },
  { href: '/subcontractors', labelKey: 'nav.subcontractors', icon: 'subcontractors', section: 'submittals' },
  { href: '/progress', labelKey: 'nav.progress', icon: 'progress', section: 'reports' },
  { href: '/month-end', label: 'Month-end', icon: 'lock', section: 'reports', admin: true },
  { href: '/updates', label: 'Log changes', icon: 'history', section: 'reports' },
  { href: '/issues', labelKey: 'nav.issues', icon: 'issues', section: 'team' },
  { href: '/lessons', label: 'Lessons learned', icon: 'lessons', section: 'team' },
  { href: '/import', label: 'Import and sync', icon: 'import', section: 'admin', needs: IMPORT_PERMISSIONS },
  { href: '/import/files', label: 'Files', icon: 'table', section: 'admin', parent: '/import', admin: true },
  { href: '/projects', label: 'Project settings', icon: 'layers', section: 'admin', admin: true },
  { href: '/users', labelKey: 'nav.users', icon: 'users', section: 'admin', admin: true },
];

/** Top-level screens everybody signed in may see (Import and sync with an upload or file permission). */
export const NAV_ITEMS: readonly NavItem[] = ALL_NAV_ITEMS.filter((item) => item.admin === undefined);

/** Screens only administrators see. */
export const ADMIN_NAV_ITEMS: readonly NavItem[] = ALL_NAV_ITEMS.filter((item) => item.admin !== undefined);

/** The pages this user can do something on, in panel order; the administrators' pages come with users:manage. */
export function visibleNavItems(can: (permission: Permission) => boolean): NavItem[] {
  const admin = can('users:manage');
  return ALL_NAV_ITEMS.filter((item) => (admin || item.admin === undefined) && (item.needs === undefined || item.needs.some(can)));
}

/** The entries of the side panel: pages reached from another page are left out. */
export const panelItems = (items: readonly NavItem[]): NavItem[] => items.filter((item) => item.parent === undefined);

const matches = (href: string, pathname: string): boolean => pathname === href || pathname.startsWith(`${href}/`);

/** A project's dashboard `/projects/<code>` (its settings page, one level deeper, belongs to Project settings). */
const isProjectDashboard = (pathname: string): boolean => /^\/projects\/[^/]+\/?$/.test(pathname);

/**
 * A link is active on its own route and on any route nested below it. The Dashboard is active on "/" and on a project's
 * dashboard, which is the same screen for one project; Project settings is not. When a longer panel link also matches, the
 * longer one wins, so exactly one entry is highlighted.
 */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/' || isProjectDashboard(pathname);
  if (!matches(href, pathname)) return false;
  if (href === '/projects' && isProjectDashboard(pathname)) return false;
  const panel = panelItems(ALL_NAV_ITEMS);
  return !panel.some((o) => o.href.length > href.length && matches(o.href, pathname));
}

/** Visible text of a navigation entry. */
export const navLabel = (item: NavItem): string => (item.labelKey ? t(item.labelKey) : (item.label ?? item.href));
