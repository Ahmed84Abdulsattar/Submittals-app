import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonthStatus } from '@innovo/contracts';
import { navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { kpis } from '@/shared/project/test-utils';
import { ProgressPage } from './progress-page';
import { VIEWER, api, months, monthsList } from './test-utils';
import { chooseOption } from '@/shared/test/choose-option';

vi.mock('next/navigation', () => navigationMock('/progress'));

beforeEach(() => {
  // The project is chosen in the scope bar; with All projects the page asks for one.
  resetUrl('project=p1');
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe('Progress: months', () => {
  it('asks for a project with All projects in the scope bar, never opening a remembered one', async () => {
    resetUrl();
    window.sessionStorage.setItem('innovo.project', 'p1');
    const listMonths = vi.fn(api().listMonths);
    renderScreen(<ProgressPage />, { ...api(), listMonths });
    expect(await screen.findByText('Choose a project')).toBeTruthy();
    expect(screen.getByText('Pick a project in the bar at the top of the page to see its months.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open the project list' })).toBeTruthy();
    expect(listMonths).not.toHaveBeenCalled();
  });

  it('lists closed months with their version, the ended month as not closed and the current month as live', async () => {
    renderScreen(<ProgressPage />, api());
    const table = await monthsList();
    expect(within(table).getByText('Live')).toBeTruthy();
    expect(within(table).getByText('Not closed')).toBeTruthy();
    expect(within(table).getByText('Closed v2')).toBeTruthy();
    expect(within(table).getByText('Closed v1')).toBeTruthy();
    // The scope bar names the project: the header is the title alone.
    expect(screen.getByRole('heading', { level: 1, name: 'Progress' }).closest('header')?.textContent).toBe('Progress');
  });

  it('shows the live month by default with the live notice, the percentage tiles and the progress table', async () => {
    renderScreen(<ProgressPage />, api());
    expect(await screen.findByText(/Live figures from the current logs/)).toBeTruthy();
    expect((await screen.findByTestId('kpi-approved-value')).textContent).toBe('95.2%');
    expect(screen.getByRole('table', { name: 'Monthly progress, last 12 months' })).toBeTruthy();
  });

  it('shows an ended month nobody closed as not closed', async () => {
    renderScreen(<ProgressPage />, api());
    await monthsList();
    fireEvent.click(screen.getByRole('button', { name: 'September 2026' }));
    expect(await screen.findByText('This month has not been closed')).toBeTruthy();
  });

  it('explains an empty month list, and shows an error with a retry', async () => {
    renderScreen(<ProgressPage />, { ...api(), listMonths: () => Promise.resolve({ items: [] }) });
    expect(await screen.findByText('No months yet')).toBeTruthy();
    cleanup();
    renderScreen(<ProgressPage />, { ...api(), listMonths: () => Promise.reject(new Error('boom')) });
    expect(await screen.findByText('We could not load this screen', undefined, { timeout: 8000 })).toBeTruthy();
  });
});

describe('Progress: a closed month', () => {
  async function openAugust(permissions?: readonly ('kpis:read' | 'snapshot:read')[]) {
    resetUrl('project=p1&month=2026-08');
    renderScreen(<ProgressPage />, api(), permissions);
    await screen.findByRole('table', { name: 'Counts of the closed month' });
  }

  it('shows the frozen figures in counts with the approval rate as the only percentage', async () => {
    await openAugust();
    const table = screen.getByRole('table', { name: 'Counts of the closed month' });
    expect(within(table).getByText('1,695')).toBeTruthy();
    expect(within(table).getByText('1,614')).toBeTruthy();
    expect(within(table).getByText('95.2%')).toBeTruthy();
    expect(within(table).queryAllByText(/%/)).toHaveLength(1);
  });

  it('compares the closed month with the closed month before it', async () => {
    await openAugust();
    const table = await screen.findByRole('table', { name: 'Change since August 2026' });
    const rows = within(table).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(rows).toEqual(['Total1014+4', 'Overdue33No change', 'Approval rate25.0%40.0%+15.0 pts']);
  });

  it('marks a month that was reconstructed at go-live', async () => {
    const getSnapshot = async (...args: Parameters<ReturnType<typeof api>['getSnapshot']>) => ({ ...(await api().getSnapshot(...args)), trigger: 'BASELINE' as const });
    resetUrl('project=p1&month=2026-08');
    renderScreen(<ProgressPage />, { ...api(), getSnapshot });
    expect(await screen.findByText('Reconstructed at go-live')).toBeTruthy();
    expect(screen.getByText(/from the log as it was that day/)).toBeTruthy();
  });

  it('shows the version history with trigger, who, when and the re-close reason', async () => {
    await openAugust();
    const history = await screen.findByRole('table', { name: 'Versions of this month-end report' });
    expect(within(history).getByText('Re-closed')).toBeTruthy();
    expect(within(history).getByText('Consultant returned late files')).toBeTruthy();
    expect(within(history).getAllByText('Sara Admin')).toHaveLength(2);
  });

  it('opens an earlier version on request', async () => {
    const getSnapshot = vi.fn(api().getSnapshot);
    resetUrl('project=p1&month=2026-08');
    renderScreen(<ProgressPage />, { ...api(), getSnapshot });
    fireEvent.click(await screen.findByRole('button', { name: 'v1, view version 1' }));
    expect(await screen.findByText('You are viewing version 1. The latest version is 2.')).toBeTruthy();
    expect(getSnapshot).toHaveBeenLastCalledWith('p1', '2026-08', { logType: 'SD', version: 1 });
  });

  it('exports the month to Excel and PDF', async () => {
    const exportSnapshot = vi.fn(() => Promise.resolve(new Blob(['x'])));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    resetUrl('project=p1&month=2026-08');
    renderScreen(<ProgressPage />, { ...api(), exportSnapshot });
    fireEvent.click(await screen.findByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(exportSnapshot).toHaveBeenCalledWith('p1', '2026-08', 'xlsx', 'SD'));
    fireEvent.click(screen.getByRole('button', { name: 'Export to PDF' }));
    await waitFor(() => expect(exportSnapshot).toHaveBeenCalledWith('p1', '2026-08', 'pdf', 'SD'));
  });

  it('offers one PDF of every log, for a project with several', async () => {
    const exportMonthReport = vi.fn(() => Promise.resolve(new Blob(['x'])));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    resetUrl('project=p1&month=2026-08');
    renderScreen(<ProgressPage />, { ...api(), exportMonthReport });
    fireEvent.click(await screen.findByRole('button', { name: 'PDF of all logs' }));
    await waitFor(() => expect(exportMonthReport).toHaveBeenCalledWith('p1', '2026-08'));
    expect(await screen.findByText(/-2026-08-all-logs\.pdf downloaded/)).toBeTruthy();
  });

  it('compares the month with another closed month, side by side', async () => {
    await openAugust();
    fireEvent.click(await screen.findByRole('button', { name: 'Compare month' }));
    chooseOption(await screen.findByLabelText('Compare with'), '2026-07');
    const table = await screen.findByRole('table', { name: 'Month-to-month comparison' });
    expect(within(table).getByRole('columnheader', { name: 'August 2026' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'July 2026' })).toBeTruthy();
    expect(within(table).queryAllByText(/%/)).toHaveLength(2); // approval rate only, once per month
    expect(within(table).getAllByText('1,614')).toHaveLength(2);
  });
});

describe('Progress: close and re-close (admin only)', () => {
  it('hides Close month and Re-close from people without the permission', async () => {
    renderScreen(<ProgressPage />, api(), VIEWER);
    await monthsList();
    expect(screen.queryByRole('link', { name: /Review and close/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Re-close/ })).toBeNull();
    expect(screen.queryByText(/have not been closed|has not been closed yet/)).toBeNull();
  });

  it('sends an admin to the Month-end page to close an ended month, from the reminder, the list and the month itself', async () => {
    const href = '/month-end?project=p1&month=2026-09';
    renderScreen(<ProgressPage />, api());
    expect(await screen.findByText(/1 ended month has not been closed yet/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Review and close' }).getAttribute('href')).toBe(href);
    const list = await monthsList();
    expect(within(list).getByRole('link', { name: 'Review and close: September 2026' }).getAttribute('href')).toBe(href);
    fireEvent.click(screen.getByRole('button', { name: 'September 2026' }));
    expect(await screen.findByText(/close it on the Month-end page/)).toBeTruthy();
  });

  it('needs a reason of at least 10 characters to re-close', async () => {
    const recloseMonth = vi.fn(() => Promise.resolve({ items: [] }));
    renderScreen(<ProgressPage />, { ...api(), recloseMonth });
    await monthsList();
    fireEvent.click(screen.getByRole('button', { name: 'Re-close August 2026' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'too short' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Re-close month' }));
    expect(recloseMonth).not.toHaveBeenCalled();
    expect(await within(dialog).findByText('Write at least 10 characters.')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Consultant returned late files' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Re-close month' }));
    await waitFor(() =>
      expect(recloseMonth).toHaveBeenCalledWith('p1', '2026-08', { logType: 'SD', reason: 'Consultant returned late files' }),
    );
  });

  it('shows the API error inside the dialog when re-closing fails', async () => {
    renderScreen(<ProgressPage />, { ...api(), recloseMonth: () => Promise.reject(new Error('The log has no data')) });
    await monthsList();
    fireEvent.click(screen.getByRole('button', { name: 'Re-close August 2026' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Consultant returned late files' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Re-close month' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
  });
});

describe('Progress: the month axis is the selector (v4)', () => {
  const point = (month: string) => ({ month, submitted: 4, approved: 2, cumulativeSubmitted: 8, cumulativeApproved: 4, cumulativeApprovalRate: 0.5 });
  const withMonths = {
    ...kpis,
    monthlyProgress: { reportMonth: '2026-10', months: ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map(point) },
  };
  const axisApi = () => ({ ...api(), getKpis: () => Promise.resolve(withMonths) });
  const axis = () => screen.findByRole('radiogroup', { name: 'Pick a month' });
  it('shows one radio per chart month with its state: seals on closed months, Live on the current one', async () => {
    renderScreen(<ProgressPage />, axisApi());
    const group = await axis();
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(5);
    const live = within(group).getByRole('radio', { name: /^October 2026: live/ });
    expect(live.getAttribute('aria-checked')).toBe('true');
    expect(within(live).getByText('Live')).toBeTruthy();
    const august = within(group).getByRole('radio', { name: 'August 2026: closed, version 2' });
    expect(august.querySelector('[data-seal="2"]')).toBeTruthy();
    expect(within(group).getByRole('radio', { name: 'July 2026: closed, version 1' }).querySelector('[data-seal="1"]')).toBeTruthy();
    expect((within(group).getByRole('radio', { name: /^June 2026/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryAllByRole('radio', { name: /^(Close|Re-close) / })).toHaveLength(0);
  });

  it('picks a month by click and by arrow keys; the figures follow', async () => {
    renderScreen(<ProgressPage />, axisApi());
    const group = await axis();
    fireEvent.click(within(group).getByRole('radio', { name: /^August 2026/ }));
    expect(await screen.findByRole('table', { name: 'Counts of the closed month' })).toBeTruthy();
    expect(screen.getByTestId('kpi-ledger').hasAttribute('data-frozen')).toBe(true);
    const august = within(await axis()).getByRole('radio', { name: /^August 2026/ });
    expect(august.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(august, { key: 'ArrowRight' });
    expect(await screen.findByText('This month has not been closed')).toBeTruthy();
    const september = within(await axis()).getByRole('radio', { name: /^September 2026/ });
    expect(september.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(september);
    fireEvent.keyDown(september, { key: 'End' });
    expect(await screen.findByText(/Live figures from the current logs/)).toBeTruthy();
  });

  it('shows the live month as a light ledger, and says why a figure has no base instead of "0 of 0"', async () => {
    renderScreen(<ProgressPage />, axisApi());
    await axis();
    const ledger = screen.getByTestId('kpi-ledger');
    expect(ledger.hasAttribute('data-frozen')).toBe(false);
    expect(within(ledger).getByTestId('kpi-late-vs-plan-count').textContent).toBe('Nothing left to submit');
    expect(screen.queryByTestId('kpi-total')).toBeNull();
  });

  it('seals the month on the axis after an admin re-closes it', async () => {
    let list = months;
    const recloseMonth = vi.fn(() => {
      list = months.map((m): MonthStatus => (m.month === '2026-08' ? { ...m, latestVersion: 3 } : m));
      return Promise.resolve({ items: [] });
    });
    renderScreen(<ProgressPage />, { ...axisApi(), listMonths: () => Promise.resolve({ items: list }), recloseMonth });
    await monthsList();
    fireEvent.click(screen.getByRole('button', { name: 'Re-close August 2026' }));
    const dialog = await screen.findByRole('dialog', { name: 'Re-close August 2026 (Shop Drawings)?' });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Consultant returned late files' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Re-close month' }));
    const sealed = await within(await axis()).findByRole('radio', { name: 'August 2026: closed, version 3' });
    expect(sealed.querySelector('[data-seal="3"][data-stamp]')).toBeTruthy();
    expect(sealed.getAttribute('aria-checked')).toBe('true');
  });
});
