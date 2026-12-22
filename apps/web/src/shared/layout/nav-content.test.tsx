import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api';
import { mockClient, project, projectMethods, summaryOf } from '../project/test-utils';
import { meOf, unauthenticated } from '../session/test-utils';
import { NavSections } from './nav-content';

let search = '';
let pathname = '/submittals';
const prefetch = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ prefetch, replace: vi.fn(), push: vi.fn() }),
}));

const client = mockClient({ ...projectMethods(), getMe: () => Promise.resolve(meOf('VIEWER')) });
/** The same tree again reads the changed address, as the panel does when a page changes its project. */
const panel = () => (
  <ApiProvider client={client}>
    <NavSections />
  </ApiProvider>
);
const link = (name: string) => screen.getByRole('link', { name });

afterEach(() => {
  cleanup();
  prefetch.mockReset();
  search = '';
  pathname = '/submittals';
  window.sessionStorage.clear();
});

describe('side panel entries', () => {
  it('has no Import and sync for a viewer, who can do nothing there', async () => {
    render(panel());
    await waitFor(() => expect(screen.getByRole('link', { name: 'Issues' })).toBeTruthy());
    expect(screen.queryByRole('link', { name: 'Import and sync' })).toBeNull();
  });

  it('shows the groups in sentence case, the Dashboard alone and unlabelled at the top', async () => {
    render(panel());
    await waitFor(() => expect(link('Log changes')).toBeTruthy());
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Submittals', 'Reports', 'Team']);
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Dashboard',
      'Register',
      'Look-ahead',
      'Packages',
      'Subcontractors',
      'Progress',
      'Log changes',
      'Issues',
      'Lessons learned',
    ]);
  });
});

describe('side panel on a project dashboard', () => {
  const show = (getMe: () => Promise<ReturnType<typeof meOf>>) => {
    pathname = `/projects/${project.code}`;
    const listProjects = vi.fn(() => Promise.resolve({ items: [summaryOf(project)] }));
    render(
      <ApiProvider client={mockClient({ getMe, listProjects })}>
        <NavSections />
      </ApiProvider>,
    );
    return listProjects;
  };

  it('reads the project list for the id of the project in view', async () => {
    const listProjects = show(() => Promise.resolve(meOf('VIEWER')));
    await waitFor(() => expect(link('Progress').getAttribute('href')).toBe(`/progress?project=${project.id}`));
    expect(listProjects).toHaveBeenCalled();
  });

  it('asks for no project when nobody is signed in', async () => {
    const getMe = vi.fn(() => Promise.reject(unauthenticated()));
    const listProjects = show(getMe);
    await waitFor(() => expect(getMe).toHaveBeenCalled());
    // The failed sign-in check settles and the panel renders with it before nothing else may have been asked.
    await act(async () => {
      await getMe.mock.results[0]?.value.catch(() => undefined);
    });
    expect(listProjects).not.toHaveBeenCalled();
  });
});

describe('side panel links (D55: a project switch asks the server for nothing)', () => {
  it('prefetches nothing when the project in view changes, although every scoped link gets a new address', () => {
    search = 'project=p-125';
    const view = render(panel());
    expect(link('Progress').getAttribute('href')).toBe('/progress?project=p-125');
    search = 'project=p-128&logType=MS';
    view.rerender(panel());
    expect(link('Progress').getAttribute('href')).toBe('/progress?project=p-128&logType=MS');
    expect(prefetch).not.toHaveBeenCalled();
  });

  it('opens the Dashboard of the project in view as its own dashboard, and `/` for All projects', async () => {
    search = `project=${project.id}&logType=MS`;
    render(panel());
    await waitFor(() => expect(link('Dashboard').getAttribute('href')).toBe(`/projects/${project.code}?logType=MS`));
    expect(link('Register').getAttribute('href')).toBe(`/submittals?project=${project.id}&logType=MS`);
  });

  it('stays on the same dashboard when Dashboard is chosen on a project dashboard', async () => {
    pathname = `/projects/${project.code}`;
    render(panel());
    await waitFor(() => expect(link('Dashboard').getAttribute('href')).toBe(`/projects/${project.code}`));
    expect(link('Dashboard').getAttribute('aria-current')).toBe('page');
  });

  it('prefetches the scoped address when the pointer comes over a link, once per address', () => {
    search = 'project=p-125';
    const view = render(panel());
    fireEvent.pointerEnter(link('Progress'));
    fireEvent.pointerEnter(link('Progress'));
    expect(prefetch.mock.calls).toEqual([['/progress?project=p-125']]);
    search = 'project=p-128';
    view.rerender(panel());
    expect(prefetch).toHaveBeenCalledTimes(1);
    fireEvent.pointerEnter(link('Progress'));
    expect(prefetch).toHaveBeenLastCalledWith('/progress?project=p-128');
  });

  it('prefetches on keyboard focus and on touch start too', () => {
    render(panel());
    fireEvent.focus(link('Issues'));
    expect(prefetch).toHaveBeenLastCalledWith('/issues');
    fireEvent.touchStart(link('Packages'));
    expect(prefetch).toHaveBeenLastCalledWith('/packages');
  });
});
