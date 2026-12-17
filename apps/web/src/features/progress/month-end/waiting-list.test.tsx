import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonthAwaitingClose, MonthReport } from '@innovo/contracts';
import { navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { chooseOption, optionsOf } from '@/shared/test/choose-option';
import { renderScreen } from '@/shared/filters/test-utils';
import { draftReport, frozenReport } from '../test-utils';
import { MonthEndPage } from './month-end-page';

vi.mock('next/navigation', () => navigationMock('/month-end'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-02T08:00:00Z') });
  resetUrl();
  window.scrollTo = vi.fn() as typeof window.scrollTo;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const code = (n: number) => `i${String(n).padStart(3, '0')}`;
/** 100 projects with September drafted; every fifth one has July open as well (no closing day). */
const september = Array.from({ length: 100 }, (_, i): MonthAwaitingClose => ({
  project: { id: `p${i + 1}`, code: code(i + 1), name: i === 41 ? 'Marina Heights' : `Project ${i + 1}` },
  month: '2026-09',
  logTypes: ['SD'],
  autoFreezeOn: i === 59 ? '2026-10-01' : '2026-10-06',
}));
const july = september.filter((_, i) => i % 5 === 0).map((m): MonthAwaitingClose => ({ ...m, month: '2026-07', autoFreezeOn: null }));

const reportOf = (projectId: string, month: string, state: MonthReport['state'] = 'DRAFT'): MonthReport => ({
  ...(state === 'DRAFT' ? draftReport : frozenReport),
  project: september.find((m) => m.project.id === projectId)?.project ?? draftReport.project,
  month,
});
function show(items: readonly MonthAwaitingClose[]) {
  renderScreen(<MonthEndPage />, {
    listMonthsAwaitingClose: () => Promise.resolve({ items: [...items] }),
    getMonthReport: (projectId, month) => Promise.resolve(reportOf(projectId, month)),
  });
  return screen.findByRole('navigation', { name: 'Waiting to be closed' });
}
const linksIn = (nav: HTMLElement) => within(within(nav).getByRole('list', { name: 'Waiting to be closed' })).getAllByRole('link');
const search = (nav: HTMLElement, value: string) => fireEvent.change(within(nav).getByRole('searchbox', { name: 'Search project' }), { target: { value } });

describe('100 projects waiting to be closed', () => {
  it('finds one project by code or name and says how many match', async () => {
    const nav = await show(september);
    expect(within(nav).getByText('100 of 100')).toBeTruthy();
    expect(within(nav).getByText(/^Earliest closing day first/)).toBeTruthy();
    search(nav, 'marina');
    expect(linksIn(nav).map((a) => a.getAttribute('href'))).toEqual(['/month-end?project=p42&month=2026-09']);
    expect(within(nav).getByText('1 of 100')).toBeTruthy();
    search(nav, 'I04');
    expect(linksIn(nav)).toHaveLength(10);
    search(nav, 'no such project');
    fireEvent.click(within(nav).getByRole('button', { name: 'Show all' }));
    expect(linksIn(nav)).toHaveLength(100);
  });

  it('puts the one past its closing day first and opens it', async () => {
    const nav = await show(september);
    const [first, second] = linksIn(nav);
    expect(first?.textContent).toContain('i060 · Project 60');
    expect(first?.textContent).toContain('Could not be closed');
    expect(first?.getAttribute('aria-current')).toBe('true');
    expect(second?.textContent).toContain('i001');
    expect(await screen.findByRole('heading', { name: 'i060 · Project 60, September 2026' })).toBeTruthy();
  });

  it('offers the months only when more than one waits', async () => {
    const one = await show(september);
    expect(within(one).queryByRole('combobox', { name: 'Month' })).toBeNull();
    cleanup();
    const nav = await show([...september, ...july]);
    const months = within(nav).getByRole('combobox', { name: 'Month' });
    expect(optionsOf(months)).toEqual(['All months', 'September 2026 (100)', 'July 2026 (20)']);
    chooseOption(months, '2026-07');
    expect(within(nav).getByText('20 of 120')).toBeTruthy();
    expect(linksIn(nav)).toHaveLength(20);
  });

  it('keeps the open month named when the search hides it', async () => {
    const nav = await show(september);
    search(nav, 'marina');
    const open = within(nav).getByRole('region', { name: 'Open now' });
    expect(within(open).getByRole('link').textContent).toContain('i060');
    search(nav, 'i060');
    expect(within(nav).queryByRole('region', { name: 'Open now' })).toBeNull();
  });

  it('is a picker on narrow screens: it names the open month and closes after a choice', async () => {
    const nav = await show(september);
    const picker = within(nav).getByRole('button', { name: /^Waiting to be closed: 100 i060 · Project 60, September 2026$/ });
    expect(picker.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(picker);
    expect(picker.getAttribute('aria-expanded')).toBe('true');
    const row = linksIn(nav)[1];
    if (row === undefined) throw new Error('no second row');
    row.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(row);
    expect(picker.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows hover, focus and the chosen row with the colours of the tables', async () => {
    const nav = await show(september);
    const [chosen, other] = linksIn(nav);
    for (const row of [chosen, other]) expect(row?.className).toMatch(/ui-focus ui-tint.*cursor-pointer.*hover:bg-\(--row-hover-fill\)/);
    expect(chosen?.className).toContain('bg-selected');
    expect(other?.className).not.toContain('bg-selected');
  });
});

describe('after closing one of many', () => {
  it('offers the next one of the search first', async () => {
    let closed = false;
    renderScreen(<MonthEndPage />, {
      listMonthsAwaitingClose: () => Promise.resolve({ items: september.filter((m) => !closed || m.project.id !== 'p60') }),
      getMonthReport: (projectId, month) => Promise.resolve(reportOf(projectId, month, closed ? 'FROZEN' : 'DRAFT')),
      closeMonth: () => {
        closed = true;
        return Promise.resolve({ items: [] });
      },
    });
    const nav = await screen.findByRole('navigation', { name: 'Waiting to be closed' });
    search(nav, 'marina');
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and close September 2026' }));
    const next = await screen.findByRole('link', { name: 'Next: i042, September 2026' });
    expect(next.getAttribute('href')).toBe('/month-end?project=p42&month=2026-09');
    await waitFor(() => expect(within(nav).getByText('1 of 99')).toBeTruthy());
  });
});
