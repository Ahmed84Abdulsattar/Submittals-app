// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ADMIN_NAV_ITEMS, isNavItemActive, NAV_ITEMS } from './nav-items';

describe('navigation', () => {
  it('puts Files, Users and Projects apart, for administrators only', () => {
    expect(ADMIN_NAV_ITEMS.map((item) => item.href)).toEqual(['/import/files', '/users', '/projects']);
  });

  it('lists the seven top-level screens (Pipeline retired, D1)', () => {
    expect(NAV_ITEMS.map((item) => item.href)).toEqual([
      '/',
      '/progress',
      '/submittals',
      '/subcontractors',
      '/issues',
      '/lessons',
      '/import',
    ]);
  });

  it('highlights Files, not Import, on the files pages', () => {
    expect(isNavItemActive('/import/files', '/import/files/f1')).toBe(true);
    expect(isNavItemActive('/import', '/import/files/f1')).toBe(false);
    expect(isNavItemActive('/import', '/import/review')).toBe(true);
    expect(isNavItemActive('/import', '/import')).toBe(true);
  });

  it('marks the dashboard active only on the root route', () => {
    expect(isNavItemActive('/', '/')).toBe(true);
    expect(isNavItemActive('/', '/issues')).toBe(false);
  });

  it('marks a tab active on its route and nested routes, not on look-alike prefixes', () => {
    expect(isNavItemActive('/submittals', '/submittals')).toBe(true);
    expect(isNavItemActive('/submittals', '/submittals/123')).toBe(true);
    expect(isNavItemActive('/import', '/imports')).toBe(false);
  });
});
