// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS, type Role } from '@innovo/contracts';
import { ADMIN_NAV_ITEMS, isNavItemActive, NAV_ITEMS, NAV_SECTIONS, panelItems, visibleNavItems } from './nav-items';

describe('navigation', () => {
  it('keeps Month-end, Files, Users and Projects for administrators only', () => {
    expect(ADMIN_NAV_ITEMS.map((item) => item.href)).toEqual(['/month-end', '/import/files', '/users', '/projects']);
  });

  it('lists the eleven top-level screens (Pipeline retired, D1)', () => {
    expect(NAV_ITEMS.map((item) => item.href)).toEqual([
      '/',
      '/progress',
      '/submittals',
      '/look-ahead',
      '/updates',
      '/packages',
      '/subcontractors',
      '/issues',
      '/lessons',
      '/import',
    ]);
  });

  it('shows Import only to who can upload or manage files', () => {
    const pages = (role: Role) => visibleNavItems((p) => ROLE_PERMISSIONS[role].includes(p)).map((item) => item.href);
    expect(pages('VIEWER')).toEqual(NAV_ITEMS.map((item) => item.href).filter((href) => href !== '/import'));
    expect(pages('ENGINEER')).toEqual(NAV_ITEMS.map((item) => item.href));
    expect(pages('TECHNICAL_MANAGER')).toEqual(NAV_ITEMS.map((item) => item.href));
    expect(pages('ADMIN')).toHaveLength(NAV_ITEMS.length + ADMIN_NAV_ITEMS.length);
  });

  it('groups the entries by what people do, and every entry has its group (ADR-0026)', () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual(['Overview', 'Submittals', 'Team', 'Manage']);
    const ids = NAV_SECTIONS.map((s) => s.id);
    for (const item of [...NAV_ITEMS, ...ADMIN_NAV_ITEMS]) expect(ids).toContain(item.section);
    const inSection = (id: string) => [...NAV_ITEMS, ...ADMIN_NAV_ITEMS].filter((i) => i.section === id).map((i) => i.href);
    expect(inSection('overview')).toEqual(['/', '/progress', '/month-end']);
    expect(inSection('team')).toEqual(['/issues', '/lessons']);
  });

  it('gives Files no panel entry of its own: it is reached from Import, which stays highlighted', () => {
    expect(panelItems(ADMIN_NAV_ITEMS).map((item) => item.href)).toEqual(['/month-end', '/users', '/projects']);
    expect(isNavItemActive('/import', '/import/files')).toBe(true);
    expect(isNavItemActive('/import', '/import/files/f1')).toBe(true);
    expect(isNavItemActive('/import', '/import/review')).toBe(true);
    expect(isNavItemActive('/import', '/import')).toBe(true);
  });

  it('marks the dashboard active on the root route and on a project dashboard, not on other pages', () => {
    expect(isNavItemActive('/', '/')).toBe(true);
    expect(isNavItemActive('/', '/issues')).toBe(false);
    expect(isNavItemActive('/', '/projects/i128')).toBe(true);
    expect(isNavItemActive('/projects', '/projects/i128')).toBe(false);
  });

  it('marks Projects active on the list and on a project settings page', () => {
    expect(isNavItemActive('/projects', '/projects')).toBe(true);
    expect(isNavItemActive('/projects', '/projects/i128/settings')).toBe(true);
    expect(isNavItemActive('/', '/projects/i128/settings')).toBe(false);
  });

  it('marks a tab active on its route and nested routes, not on look-alike prefixes', () => {
    expect(isNavItemActive('/submittals', '/submittals')).toBe(true);
    expect(isNavItemActive('/submittals', '/submittals/123')).toBe(true);
    expect(isNavItemActive('/import', '/imports')).toBe(false);
  });
});
