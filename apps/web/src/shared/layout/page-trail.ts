import type { Crumb } from '@innovo/ui';
import { ADMIN_NAV_ITEMS, NAV_ITEMS, navLabel } from './nav-items';
import { PanelLink } from './panel-link';

/** The link of a child page's trail: the side panel's own, so a step back runs the same page change (ADR-0026). */
export const TrailLink = PanelLink;

/**
 * A step of a child page's trail that names a side-panel page with the panel's label, so the two never differ.
 * `to` is the address the step opens (the panel page with the project and filters kept), the page itself by default.
 */
export function navCrumb(page: string, to: string = page): Crumb {
  const item = [...NAV_ITEMS, ...ADMIN_NAV_ITEMS].find((entry) => entry.href === page);
  return { label: item === undefined ? page : navLabel(item), href: to };
}

/** The last step: this page, by name, not a link. */
export const hereCrumb = (label: string): Crumb => ({ label });
