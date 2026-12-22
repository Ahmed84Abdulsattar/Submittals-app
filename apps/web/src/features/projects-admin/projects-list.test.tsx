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
  const names = () => within(screen.getByRole('table', { name: 'All projects' })).getAllByRole('link').map((a) => a.textContent);
  const open = async () => {
    renderWithSession(<ProjectsPage />, {
      ...projectMethods(),
      getMe: () => Promise.resolve(meOf('ADMIN', { permissions: ['projects:read', 'projects:approve'] })),
      listAdminProjects: () => Promise.resolve({ items: many }),
    });
    await screen.findByRole('link', { name: 'Project 0' });
  };

  it('shows 50 rows a page in the order given, and the rest on the next page', async () => {
    await open();
    expect(names()).toHaveLength(50);
    expect(names()[0]).toBe('Project 0');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(names()).toEqual(many.slice(50).map((p) => p.name));
  });

  it('lets a long name wrap in its cell, and gives the file column a width so the name keeps the rest', async () => {
    await open();
    const cell = screen.getByRole('link', { name: 'Project 0' }).closest('td');
    expect(cell?.className.split(' ')).toContain('whitespace-normal');
    expect(cell?.className.split(' ')).not.toContain('whitespace-nowrap');
    const table = screen.getByRole('table', { name: 'All projects' });
    const file = within(table).getAllByRole('columnheader').find((h) => /file/i.test(h.textContent ?? ''));
    expect(file?.style.width).toBe('13rem');
  });

  it('narrows by status, each with its count, and by code or name', async () => {
    await open();
    const status = screen.getByRole('radiogroup', { name: 'Status' });
    // No Pending segment (no approval step); a project left pending from before is counted under All.
    expect(within(status).getAllByRole('radio').map((r) => r.textContent)).toEqual(['All 60', 'Active 58', 'Archived 1']);
    fireEvent.click(within(status).getByRole('radio', { name: 'Archived 1' }));
    expect(names()).toEqual(['Project 41']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'i107' } });
    expect(await screen.findByText('No project matches')).toBeTruthy();
    fireEvent.click(within(status).getByRole('radio', { name: 'All 60' }));
    expect(names()).toEqual(['Project 7']);
    expect(screen.getByText('1 project found')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'zzz' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Show all projects' }));
    expect(names()).toHaveLength(50);
    expect((screen.getByRole('searchbox', { name: 'Search' }) as HTMLInputElement).value).toBe('');
  });
});
