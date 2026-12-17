import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigationMock } from '@/shared/filters/test-navigation';
import { emptyKpis, kpis } from '@/shared/project/test-utils';
import { ProjectRows } from './components/project-rows';
import type { ProjectRow } from './lib/project-order';

vi.mock('next/navigation', () => navigationMock('/'));
afterEach(cleanup);

const row = (n: number, overdue: { count: number; rate: number | null }, name = `Project ${n}`): ProjectRow => ({
  projectId: `p${n}`,
  code: `i${100 + n}`,
  name,
  tiles: { ...kpis.tiles, total: 1000 + n, overdue },
});
/** `count` projects; the later ones are more overdue. */
const many = (count: number) => Array.from({ length: count }, (_, i) => row(i + 1, { count: i + 1, rate: (i + 1) / 1000 }));
const show = (rows: ProjectRow[]) => render(<ProjectRows logType="SD" projects={[]} rows={rows} />);

const table = () => screen.getByRole('table', { name: 'Projects' });
const names = () => within(table()).getAllByRole('link').map((l) => l.textContent);
const cards = () => within(screen.getByRole('list', { name: 'Projects' })).getAllByRole('listitem');
const sortBy = (column: string) => fireEvent.click(within(table()).getByRole('button', { name: column }));
const search = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search projects' }), { target: { value } });

describe('Projects table: projects without rows (audit A14)', () => {
  it('counts them in one muted line under the table; Show names them, each opening its dashboard', () => {
    const none = (n: number, name: string) => ({ ...row(n, { count: 0, rate: null }, name), tiles: emptyKpis.tiles });
    show([row(28, { count: 1, rate: 0.1 }, 'Tower Residences'), none(21, 'Palm Court'), none(22, 'Creek View')]);
    expect(names()).toEqual(['Tower Residences']);
    const line = screen.getByTestId('projects-no-rows');
    expect(line.textContent).toBe('2 projects have no rows in this logShow');
    expect(line.className).toContain('text-fg-muted');
    const toggle = within(line).getByRole('button', { name: 'Show' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(within(line).getByRole('link', { name: 'Palm Court' }).getAttribute('href')).toContain('i121');
    expect(within(line).getAllByRole('link')).toHaveLength(2);
    fireEvent.click(within(line).getByRole('button', { name: 'Hide' }));
    expect(within(line).queryByRole('link')).toBeNull();
  });
});

describe('Projects table: many projects', () => {
  it('leads with the most overdue and shows ten rows (five cards on a phone), then all of them', () => {
    show(many(30));
    expect(names().slice(0, 2)).toEqual(['Project 30', 'Project 29']);
    expect(names()).toHaveLength(10);
    expect(cards()).toHaveLength(5);
    const [more] = screen.getAllByRole('button', { name: 'Show all 30 projects' });
    fireEvent.click(more as HTMLElement);
    expect(names()).toHaveLength(30);
    expect(cards()).toHaveLength(30);
    fireEvent.click(screen.getAllByRole('button', { name: 'Show fewer' })[0] as HTMLElement);
    expect(names()).toHaveLength(10);
  });

  it('sorts by each column; the third click goes back to the most overdue first', () => {
    show([row(1, { count: 5, rate: 0.5 }, 'Beta'), row(2, { count: 9, rate: 0.1 }, 'Alpha'), row(3, { count: 0, rate: null }, 'Gamma')]);
    expect(names()).toEqual(['Beta', 'Alpha', 'Gamma']);
    sortBy('Project');
    expect(names()).toEqual(['Alpha', 'Beta', 'Gamma']);
    sortBy('Project');
    expect(names()).toEqual(['Gamma', 'Beta', 'Alpha']);
    sortBy('Project');
    expect(names()).toEqual(['Beta', 'Alpha', 'Gamma']);
    sortBy('Overdue');
    expect(names()).toEqual(['Gamma', 'Alpha', 'Beta']);
    expect(within(table()).getByRole('columnheader', { name: 'Overdue' }).getAttribute('aria-sort')).toBe('ascending');
    sortBy('Total');
    sortBy('Total');
    expect(names()).toEqual(['Gamma', 'Alpha', 'Beta']);
  });

  it('finds a project by its code or name, also one without rows', () => {
    show([...many(11), { ...row(50, { count: 0, rate: null }, 'Palm Court'), tiles: emptyKpis.tiles }]);
    search('i107');
    expect(names()).toEqual(['Project 7']);
    expect(screen.queryByTestId('projects-no-rows')).toBeNull();
    search('palm');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('No project with rows in this log matches.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Palm Court' })).toBeTruthy();
    search('zzz');
    expect(screen.getByText('No project matches.')).toBeTruthy();
  });

  it('has no search and no "Show all" for a few projects', () => {
    show(many(3));
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull();
  });
});
