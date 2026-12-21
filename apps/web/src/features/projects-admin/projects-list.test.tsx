import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ProjectAdminRow } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { projectMethods } from '@/shared/project/test-utils';
import { meOf, renderWithSession } from '@/shared/session/test-utils';
import { ProjectsPage } from './projects-page';

vi.mock('next/navigation', () => ({ usePathname: () => '/projects', useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
afterEach(cleanup);

const row = (i: number): ProjectAdminRow => ({
  id: `p${i}`,
  code: `i${100 + i}`,
  name: `Project ${i}`,
  status: i === 40 ? 'PENDING' : i === 41 ? 'ARCHIVED' : 'ACTIVE',
  files: { SD: null, MS: null, AB: null },
  submittals: { SD: 0, MS: 0, AB: 0 },
  rowsToReview: 0,
  lastImportAt: null,
  memberCount: 0,
  image: null,
});

describe('Projects page with many projects', () => {
  const many = Array.from({ length: 60 }, (_, i) => row(i));
  const cards = () => within(screen.getByRole('list', { name: 'All projects' })).getAllByRole('listitem');
  const open = async () => {
    renderWithSession(<ProjectsPage />, {
      ...projectMethods(),
      getMe: () => Promise.resolve(meOf('ADMIN', { permissions: ['projects:read', 'projects:approve'] })),
      listAdminProjects: () => Promise.resolve({ items: many }),
    });
    await screen.findByRole('list', { name: 'All projects' });
  };

  it('starts with 24 cards in the order given; Show more adds 24 and moves to the first new card', async () => {
    await open();
    expect(cards()).toHaveLength(24);
    expect(within(cards()[0] as HTMLElement).getByRole('link').textContent).toBe('Project 0');
    expect(screen.getByText('Showing 24 of 60 projects')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(cards()).toHaveLength(48);
    expect(document.activeElement).toBe(within(cards()[24] as HTMLElement).getByRole('link'));
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(cards()).toHaveLength(60);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('narrows by status, each with its count, and by code or name', async () => {
    await open();
    const status = screen.getByRole('radiogroup', { name: 'Status' });
    // No Pending segment (no approval step); a project left pending from before is counted under All.
    expect(within(status).getAllByRole('radio').map((r) => r.textContent)).toEqual(['All 60', 'Active 58', 'Archived 1']);
    fireEvent.click(within(status).getByRole('radio', { name: 'Archived 1' }));
    expect(cards().map((c) => within(c).getByRole('link').textContent)).toEqual(['Project 41']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'i107' } });
    expect(await screen.findByText('No project matches')).toBeTruthy();
    fireEvent.click(within(status).getByRole('radio', { name: 'All 60' }));
    expect(cards().map((c) => within(c).getByRole('link').textContent)).toEqual(['Project 7']);
    expect(screen.getByText('1 project found')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'zzz' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Show all projects' }));
    expect(cards()).toHaveLength(24);
    expect((screen.getByRole('searchbox', { name: 'Search' }) as HTMLInputElement).value).toBe('');
  });
});
