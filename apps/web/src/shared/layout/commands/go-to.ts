import type { NavItem } from '../nav-items';

/** `g` then a letter (v4 §14.5). Only pages the user can open are bound: admin pages come with ADMIN_NAV_ITEMS. */
export const GO_TO_KEYS: Readonly<Record<string, string>> = {
  d: '/',
  p: '/progress',
  n: '/look-ahead',
  c: '/updates',
  r: '/submittals',
  k: '/packages',
  s: '/subcontractors',
  i: '/issues',
  l: '/lessons',
  u: '/import',
  f: '/import/files',
  o: '/projects',
  a: '/users',
};

export interface GoToBinding {
  key: string;
  item: NavItem;
}

/** The g-bindings for the visible pages, in the panel's order. */
export function goToBindings(items: readonly NavItem[]): GoToBinding[] {
  return Object.entries(GO_TO_KEYS).flatMap(([key, href]) => {
    const item = items.find((i) => i.href === href);
    return item ? [{ key, item }] : [];
  });
}
