import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS } from '@innovo/contracts';
import { meOf, renderWithSession } from '../session/test-utils';
import { AppShell } from './app-shell';
import type { NavPreference } from './preferences';

let pathname = '/submittals';
let search = '';
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const asViewer = { getMe: () => Promise.resolve(meOf('VIEWER')) };
const asAdmin = { getMe: () => Promise.resolve(meOf('ADMIN', { permissions: [...ROLE_PERMISSIONS.ADMIN] })) };

function setWide(wide: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('1280') ? wide : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

const clearCookie = () => {
  document.cookie = 'innovo.nav=; path=/; max-age=0';
};

function renderShell(methods = asViewer, initialNav: NavPreference = 'expanded') {
  return renderWithSession(
    <AppShell initialNav={initialNav}>
      <p>page</p>
    </AppShell>,
    methods,
  );
}

/** The side panel (the drawer and the rail both hold a "Main" navigation). */
const rail = () => document.querySelector('[data-collapsed]') as HTMLElement;

beforeEach(() => setWide(true));
afterEach(() => {
  cleanup();
  clearCookie();
  pathname = '/submittals';
  search = '';
  window.sessionStorage.clear();
});

describe('side panel', () => {
  it('lists the links in sections and marks the current route', () => {
    renderShell();
    const nav = within(rail()).getByRole('navigation', { name: 'Main' });
    // Every page but Import, where a viewer has nothing to do.
    expect(nav.querySelectorAll('a')).toHaveLength(9);
    expect(within(nav).getByRole('link', { name: 'Register' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBeNull();
    expect(within(nav).getByText('Overview')).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Lessons learned' }).getAttribute('href')).toBe('/lessons');
  });

  it('shows the Users link to administrators only', async () => {
    renderShell(asAdmin);
    expect(await within(rail()).findByRole('link', { name: 'Users' })).toBeTruthy();
    cleanup();
    renderShell(asViewer);
    await within(rail()).findByRole('button', { name: /Amira Admin/ });
    expect(within(rail()).queryByRole('link', { name: 'Users' })).toBeNull();
  });

  it('groups the links by task and reaches Files through Import, for administrators too (ADR-0026)', async () => {
    renderShell(asAdmin);
    const nav = within(rail()).getByRole('navigation', { name: 'Main' });
    await within(nav).findByRole('link', { name: 'Projects' });
    expect(['Overview', 'Submittals', 'Team', 'Manage'].map((name) => within(nav).getByRole('region', { name }))).toHaveLength(4);
    expect(within(nav).queryByRole('link', { name: 'Files' })).toBeNull();
    expect(nav.querySelectorAll('a')).toHaveLength(13);
  });

  it('keeps the project and the log in view when moving to another page', () => {
    search = 'project=p-125&logType=MS&status=C';
    renderShell();
    const href = (name: string) => within(rail()).getByRole('link', { name }).getAttribute('href');
    expect(href('Dashboard')).toBe('/?projectIds=p-125&logType=MS');
    expect(href('Progress')).toBe('/progress?project=p-125&logType=MS');
    expect(href('Subcontractors')).toBe('/subcontractors?projectIds=p-125&logType=MS');
    expect(href('Issues')).toBe('/issues');
  });

  it('remembers the scope on a page that has none (Issues), and forgets the project after All projects', () => {
    search = 'project=p-125';
    renderShell();
    cleanup();
    pathname = '/issues';
    search = '';
    renderShell();
    expect(within(rail()).getByRole('link', { name: 'Register' }).getAttribute('href')).toBe('/submittals?project=p-125');
    cleanup();
    pathname = '/';
    renderShell();
    expect(within(rail()).getByRole('link', { name: 'Register' }).getAttribute('href')).toBe('/submittals');
  });

  it('collapses and expands with the toggle, and saves the choice in a cookie', () => {
    renderShell();
    const toggle = within(rail()).getByRole('button', { name: 'Collapse navigation' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBeTruthy();
    fireEvent.click(toggle);
    expect(document.cookie).toContain('innovo.nav=collapsed');
    const expand = within(rail()).getByRole('button', { name: 'Expand navigation' });
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('[data-nav]')?.getAttribute('data-nav')).toBe('collapsed');
    fireEvent.click(expand);
    expect(document.cookie).toContain('innovo.nav=expanded');
  });

  it('starts collapsed when the server read the cookie as collapsed', () => {
    renderShell(asViewer, 'collapsed');
    expect(document.querySelector('[data-nav]')?.getAttribute('data-nav')).toBe('collapsed');
    expect(within(rail()).getByRole('button', { name: 'Expand navigation' })).toBeTruthy();
    // Collapsed links keep their accessible names.
    expect(within(rail()).getByRole('link', { name: 'Dashboard' })).toBeTruthy();
  });

  it('keeps every icon visible and clickable in the collapsed rail, with the active one marked', () => {
    renderShell(asAdmin, 'collapsed');
    const nav = within(rail()).getByRole('navigation', { name: 'Main' });
    const links = nav.querySelectorAll('a');
    expect(links.length).toBeGreaterThanOrEqual(6);
    links.forEach((link) => {
      expect(link.querySelector('svg')).not.toBeNull();
      expect(link.getAttribute('href')).toBeTruthy();
      expect(link.closest('[hidden], [aria-hidden="true"]')).toBeNull();
    });
    const register = within(nav).getByRole('link', { name: 'Register' });
    expect(register.getAttribute('aria-current')).toBe('page');
    expect(register.querySelector('svg')).not.toBeNull();
  });

  it('keeps the icons in the tablet rail before and after it is expanded', () => {
    setWide(false);
    renderShell();
    const icons = () => within(rail()).getByRole('link', { name: 'Issues' }).querySelector('svg');
    expect(icons()).not.toBeNull();
    fireEvent.click(within(rail()).getByRole('button', { name: 'Expand navigation' }));
    expect(icons()).not.toBeNull();
  });

  it('toggles with "[" unless focus is in a field', () => {
    renderShell();
    fireEvent.keyDown(document.body, { key: '[' });
    expect(document.querySelector('[data-nav]')?.getAttribute('data-nav')).toBe('collapsed');
    const input = document.createElement('input');
    document.body.append(input);
    fireEvent.keyDown(input, { key: '[' });
    expect(document.querySelector('[data-nav]')?.getAttribute('data-nav')).toBe('collapsed');
    input.remove();
  });

  it('from 1280 px stays expanded (and saved) when a link is chosen or Escape is pressed', () => {
    renderShell();
    const nav = within(rail()).getByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Issues' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(rail().getAttribute('data-collapsed')).toBe('false');
    expect(document.querySelector('[data-nav]')?.getAttribute('data-nav')).toBe('expanded');
    expect(document.cookie).not.toContain('innovo.nav=collapsed');
  });

  it('collapses the overlaying tablet rail when a link is chosen', () => {
    setWide(false);
    renderShell();
    fireEvent.click(within(rail()).getByRole('button', { name: 'Expand navigation' }));
    fireEvent.click(within(rail()).getByRole('link', { name: 'Issues' }));
    expect(rail().getAttribute('data-collapsed')).toBe('true');
  });

  it('opens an overlay (not saved) between 768 and 1279 px and closes it with Escape', () => {
    setWide(false);
    renderShell();
    fireEvent.click(within(rail()).getByRole('button', { name: 'Expand navigation' }));
    expect(rail().getAttribute('data-collapsed')).toBe('false');
    expect(document.cookie).not.toContain('innovo.nav');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(rail().getAttribute('data-collapsed')).toBe('true');
  });
});

describe('phone drawer', () => {
  it('opens from the menu button, closes with Escape and returns focus to the button', async () => {
    renderShell();
    const menu = screen.getByRole('button', { name: 'Open menu' });
    fireEvent.click(menu);
    const dialog = await screen.findByRole('dialog', { name: 'Menu' });
    expect(within(dialog).getByRole('link', { name: 'Dashboard' })).toBeTruthy();
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    // The drawer leaves with its exit motion (v4 §14.4.7), then unmounts.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes when a link is chosen', async () => {
    renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const dialog = await screen.findByRole('dialog', { name: 'Menu' });
    fireEvent.click(within(dialog).getByRole('link', { name: 'Issues' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('API note (audit A12)', () => {
  it('sits in the side panel foot, not under the page', async () => {
    renderShell({ ...asViewer, health: () => Promise.resolve({ status: 'ok' }) } as typeof asViewer);
    const note = await within(rail()).findByTestId('api-status');
    expect(note.textContent).toMatch(/Demo mode|Connected/);
    expect(document.querySelector('footer')).toBeNull();
  });
});

describe('sign-in screens', () => {
  it('have no panel, bar or navigation', () => {
    pathname = '/login';
    renderShell();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open menu' })).toBeNull();
    expect(document.querySelector('[data-collapsed]')).toBeNull();
  });
});
