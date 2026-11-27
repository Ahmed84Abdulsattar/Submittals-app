import type { IconName } from '@innovo/ui';
import { t, type MessageKey } from '../i18n';

export type NavSectionId = 'overview' | 'logs' | 'data' | 'admin';

export interface NavItem {
  href: string;
  /** i18n key, or a literal `label` for entries without a shared message. */
  labelKey?: MessageKey;
  label?: string;
  icon: IconName;
  section: NavSectionId;
}

/** Section order and labels of the side panel (docs/design/v2-direction.md §5). */
export const NAV_SECTIONS: readonly { id: NavSectionId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'logs', label: 'Logs' },
  { id: 'data', label: 'Data' },
  { id: 'admin', label: 'Admin' },
];

/** Top-level screens. Order = panel order. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', labelKey: 'nav.dashboard', icon: 'dashboard', section: 'overview' },
  { href: '/progress', labelKey: 'nav.progress', icon: 'progress', section: 'overview' },
  { href: '/submittals', labelKey: 'nav.register', icon: 'register', section: 'logs' },
  { href: '/subcontractors', labelKey: 'nav.subcontractors', icon: 'subcontractors', section: 'logs' },
  { href: '/issues', labelKey: 'nav.issues', icon: 'issues', section: 'logs' },
  { href: '/lessons', label: 'Lessons learned', icon: 'lessons', section: 'logs' },
  { href: '/import', labelKey: 'nav.import', icon: 'import', section: 'data' },
];

const matches = (href: string, pathname: string): boolean => pathname === href || pathname.startsWith(`${href}/`);

/**
 * A link is active on its own route and on any route nested below it; the dashboard only on "/". When a longer link also
 * matches (Files under Import), the longer one wins, so only one entry is highlighted.
 */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  if (!matches(href, pathname)) return false;
  return ![...NAV_ITEMS, ...ADMIN_NAV_ITEMS].some((o) => o.href.length > href.length && matches(o.href, pathname));
}

/** Screens only administrators see (shown with users:manage; the API enforces each route too): Files, Users, Projects. */
export const ADMIN_NAV_ITEMS: readonly NavItem[] = [
  { href: '/import/files', label: 'Files', icon: 'table', section: 'data' },
  { href: '/users', labelKey: 'nav.users', icon: 'users', section: 'admin' },
  { href: '/projects', label: 'Projects', icon: 'layers', section: 'admin' },
];

/** Visible text of a navigation entry. */
export const navLabel = (item: NavItem): string => (item.labelKey ? t(item.labelKey) : (item.label ?? item.href));
