import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api';
import { mockClient } from '../project/test-utils';
import { meOf } from '../session/test-utils';
import { NavSections } from './nav-content';

let search = '';
const prefetch = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/submittals',
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ prefetch, replace: vi.fn(), push: vi.fn() }),
}));

const client = mockClient({ getMe: () => Promise.resolve(meOf('VIEWER')) });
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
  window.sessionStorage.clear();
});

describe('side panel entries', () => {
  it('has no Import for a viewer, who can do nothing there', async () => {
    render(panel());
    await waitFor(() => expect(screen.getByRole('link', { name: 'Issues' })).toBeTruthy());
    expect(screen.queryByRole('link', { name: 'Import' })).toBeNull();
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
    expect(link('Dashboard').getAttribute('href')).toBe('/?projectIds=p-128&logType=MS');
    expect(prefetch).not.toHaveBeenCalled();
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
