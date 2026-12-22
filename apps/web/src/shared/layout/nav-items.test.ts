// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS, type Role } from '@innovo/contracts';
import { ADMIN_NAV_ITEMS, isNavItemActive, NAV_ITEMS, NAV_SECTIONS, navLabel, panelItems, visibleNavItems } from './nav-items';

const hrefs = (items: readonly { href: string }[]) => items.map((item) => item.href);

describe('navigation', () => {
  it('keeps Month-end, Files, Project settings and Users for administrators only', () => {
    expect(hrefs(ADMIN_NAV_ITEMS)).toEqual(['/month-end', '/import/files', '/projects', '/users']);
  });

  it('lists the top-level screens everybody may see, in panel order', () => {
    expect(hrefs(NAV_ITEMS)).toEqual([
      '/',
      '/submittals',
      '/look-ahead',
      '/packages',
      '/subcontractors',
      '/progress',
      '/updates',
      '/issues',
      '/lessons',
      '/import',
    ]);
  });

  it('shows Import and sync only to who can upload or manage files', () => {
    const pages = (role: Role) => hrefs(visibleNavItems((p) => ROLE_PERMISSIONS[role].includes(p)));
    expect(pages('VIEWER')).toEqual(hrefs(NAV_ITEMS).filter((href) => href !== '/import'));
    expect(pages('ENGINEER')).toEqual(hrefs(NAV_ITEMS));
    expect(pages('TECHNICAL_MANAGER')).toEqual(hrefs(NAV_ITEMS));
    expect(pages('ADMIN')).toHaveLength(NAV_ITEMS.length + ADMIN_NAV_ITEMS.length);
  });

  it('groups the entries by what people do, in sentence case, and every entry has its group (ADR-0026)', () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual(['', 'Submittals', 'Reports', 'Team', 'Admin']);
    const ids = NAV_SECTIONS.map((s) => s.id);
    const admin = visibleNavItems(() => true);
    for (const item of admin) expect(ids).toContain(item.section);
    const inSection = (id: string) => hrefs(panelItems(admin.filter((i) => i.section === id)));
    expect(inSection('home')).toEqual(['/']);
    expect(inSection('submittals')).toEqual(['/submittals', '/look-ahead', '/packages', '/subcontractors']);
    expect(inSection('reports')).toEqual(['/progress', '/month-end', '/updates']);
    expect(inSection('team')).toEqual(['/issues', '/lessons']);
    expect(inSection('admin')).toEqual(['/import', '/projects', '/users']);
  });

  it('names the entries as their pages are titled', () => {
    const labels = Object.fromEntries(visibleNavItems(() => true).map((item) => [item.href, navLabel(item)]));
    expect(labels).toMatchObject({
      '/updates': 'Log changes',
      '/import': 'Import and sync',
      '/projects': 'Project settings',
      '/month-end': 'Month-end',
      '/': 'Dashboard',
    });
  });

  it('gives Files no panel entry of its own: it is reached from Import, which stays highlighted', () => {
    expect(hrefs(panelItems(ADMIN_NAV_ITEMS))).toEqual(['/month-end', '/projects', '/users']);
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

  it('marks Project settings active on the list and on a project settings page', () => {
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
