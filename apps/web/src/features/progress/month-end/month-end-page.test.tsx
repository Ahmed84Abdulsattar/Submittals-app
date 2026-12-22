import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MonthAwaitingClose, MonthReport, SaveMonthReport } from '@innovo/contracts';
import { navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import type { ApiClient } from '@/shared/api';
import { renderScreen } from '@/shared/filters/test-utils';
import { VIEWER, draftReport, frozenReport } from '../test-utils';
import { MonthEndPage } from './month-end-page';
import { WrittenReport } from './written-report';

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

const september: MonthAwaitingClose = {
  project: draftReport.project,
  month: '2026-09',
  logTypes: ['SD'],
  autoFreezeOn: '2026-10-06',
};
const july: MonthAwaitingClose = {
  project: { id: 'p2', code: 'i125', name: 'Marina' },
  month: '2026-07',
  logTypes: ['MS'],
  autoFreezeOn: null,
};

/** An API that remembers the notes and whether the month was closed. */
function server() {
  let report: MonthReport = draftReport;
  const calls: string[] = [];
  return {
    calls,
    listMonthsAwaitingClose: () => Promise.resolve({ items: report.state === 'DRAFT' ? [september, july] : [july] }),
    getMonthReport: () => Promise.resolve(report),
    saveMonthReport: vi.fn((_p: string, _m: string, { text }: SaveMonthReport) => {
      calls.push('save');
      report = { ...report, text };
      return Promise.resolve(report);
    }),
    closeMonth: vi.fn<ApiClient['closeMonth']>(() => {
      calls.push('close');
      report = { ...frozenReport, text: report.text };
      return Promise.resolve({ items: [] });
    }),
  };
}

const confirmButton = () => screen.findByRole('button', { name: 'Confirm and close September 2026' });

describe('Month-end page', () => {
  it('says why the running month is not here and from when it can be closed; the figures name their day', async () => {
    renderScreen(<MonthEndPage />, server());
    const running = await screen.findByText(/October 2026 is still running\. It can be closed from 1 Nov 2026/);
    // Said in a note, with the automatic closing; the title row carries only the count.
    expect(running.closest('[role="note"]')?.textContent).toContain('closed automatically');
    expect(await screen.findByText(/As they stood on 30 Sep 2026/)).toBeTruthy();
    expect(screen.getByText('2 months waiting to be closed')).toBeTruthy();
  });

  it('opens the first waiting month: figures, what needs a look, issues and when it closes by itself', async () => {
    renderScreen(<MonthEndPage />, server());
    const waiting = await screen.findByRole('navigation', { name: 'Waiting to be closed' });
    const links = within(waiting).getAllByRole('link');
    // The month with a closing day first; the older one simply waits.
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/month-end?project=p1&month=2026-09', '/month-end?project=p2&month=2026-07']);
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual(['true', null]);
    const figures = await screen.findByRole('table', { name: 'Figures of the month by log' });
    expect(within(figures).getByText('1,695')).toBeTruthy();
    expect(screen.getByText(/Confirm by 0?5 Oct 2026, then it is closed automatically/)).toBeTruthy();
    expect(screen.getByText(/3 rows wait for review and are not counted/)).toBeTruthy();
    expect(screen.getByText('Curtain wall brackets late')).toBeTruthy();
    expect(screen.getByText('1 check needs a look. You can still confirm.')).toBeTruthy();
  });

  it('shows under each figure how much it moved since the closed month before', async () => {
    renderScreen(<MonthEndPage />, server());
    const table = await screen.findByRole('table', { name: 'Figures of the month by log' });
    expect(within(table).getByText('Change since August 2026')).toBeTruthy();
    expect(within(table).getByText('+4')).toBeTruthy();
    expect(within(table).getByText('No change')).toBeTruthy();
    expect(within(table).getByText('+15.0 pts')).toBeTruthy();
  });

  it('saves the notes when the writer leaves a box, only if something changed', async () => {
    const api = server();
    renderScreen(<MonthEndPage />, api);
    const box = await screen.findByLabelText('Actions taken');
    fireEvent.blur(box);
    expect(api.saveMonthReport).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: 'Second supplier approved.' } });
    fireEvent.blur(box);
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(api.saveMonthReport).toHaveBeenCalledWith('p1', '2026-09', {
      text: { technicalIssues: '', actionsTaken: 'Second supplier approved.', impactNotes: '' },
    });
  });

  it('one click saves the last notes, then closes every log, and offers the report and the next month', async () => {
    const api = server();
    renderScreen(<MonthEndPage />, api);
    fireEvent.change(await screen.findByLabelText('Impact'), { target: { value: 'Five days.' } });
    fireEvent.click(await confirmButton());
    expect(await screen.findByText('i128, September 2026 is closed')).toBeTruthy();
    expect(api.calls).toEqual(['save', 'close']);
    expect(api.closeMonth).toHaveBeenCalledWith('p1', '2026-09', {});
  });

  it('waits for a save that is still running, then saves what was typed meanwhile, then closes', async () => {
    const api = server();
    const answers: (() => void)[] = [];
    const save = api.saveMonthReport;
    const slow = vi.fn<ApiClient['saveMonthReport']>((...args) => new Promise((resolve) => answers.push(() => resolve(save(args[0], args[1], args[2])))));
    renderScreen(<MonthEndPage />, { ...api, saveMonthReport: slow });
    const first = await screen.findByLabelText('Actions taken');
    fireEvent.change(first, { target: { value: 'Second supplier.' } });
    fireEvent.blur(first);
    await waitFor(() => expect(answers).toHaveLength(1));
    const second = screen.getByLabelText('Impact');
    fireEvent.change(second, { target: { value: 'Five days.' } });
    fireEvent.blur(second);
    fireEvent.click(await confirmButton());
    answers[0]?.();
    await waitFor(() => expect(answers).toHaveLength(2));
    expect(api.closeMonth).not.toHaveBeenCalled();
    answers[1]?.();
    expect(await screen.findByText('i128, September 2026 is closed')).toBeTruthy();
    expect(api.calls).toEqual(['save', 'save', 'close']);
    expect(slow.mock.calls[1]?.[2].text).toMatchObject({ actionsTaken: 'Second supplier.', impactNotes: 'Five days.' });
  });

  it('says so when the automatic closing did not work', async () => {
    const late = { ...september, autoFreezeOn: '2026-10-01' };
    const report = { ...draftReport, autoFreezeOn: '2026-10-01' };
    renderScreen(<MonthEndPage />, { ...server(), listMonthsAwaitingClose: () => Promise.resolve({ items: [late] }), getMonthReport: () => Promise.resolve(report) });
    expect(await screen.findByText('Could not be closed')).toBeTruthy();
    expect(await screen.findByText(/The automatic closing did not work/)).toBeTruthy();
  });

  it('keeps the month open and says why when closing fails', async () => {
    renderScreen(<MonthEndPage />, { ...server(), closeMonth: () => Promise.reject(new Error('The database is busy')) });
    fireEvent.click(await confirmButton());
    expect((await screen.findByRole('alert')).textContent).toBe('The month could not be closed. The database is busy');
    expect(await confirmButton()).toBeTruthy();
  });

  it('does not close when the notes could not be saved', async () => {
    const api = { ...server(), saveMonthReport: () => Promise.reject(new Error('offline')) };
    renderScreen(<MonthEndPage />, api);
    fireEvent.change(await screen.findByLabelText('Impact'), { target: { value: 'Five days.' } });
    fireEvent.click(await confirmButton());
    expect(await screen.findByText(/The month could not be closed\./)).toBeTruthy();
    expect(api.closeMonth).not.toHaveBeenCalled();
  });

  it('takes notes for the running month but offers no confirm button', async () => {
    resetUrl('project=p1&month=2026-10');
    const running: MonthReport = { ...draftReport, month: '2026-10', autoFreezeOn: null, logs: [{ logType: 'SD', closedVersion: null, tiles: null, change: null }] };
    renderScreen(<MonthEndPage />, { ...server(), getMonthReport: () => Promise.resolve(running) });
    expect(await screen.findByText(/This month is still running/)).toBeTruthy();
    expect(screen.getByLabelText('Impact')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Confirm and close/ })).toBeNull();
  });

  it('says so when nothing waits, and keeps everyone but administrators out', async () => {
    renderScreen(<MonthEndPage />, { listMonthsAwaitingClose: () => Promise.resolve({ items: [] }) });
    expect(await screen.findByText('Every month is closed')).toBeTruthy();
    cleanup();
    const listMonthsAwaitingClose = vi.fn(() => Promise.resolve({ items: [] }));
    renderScreen(<MonthEndPage />, { listMonthsAwaitingClose }, VIEWER);
    const state = await screen.findByTestId('no-access');
    expect(within(state).getByRole('heading', { name: 'Only administrators close months' })).toBeTruthy();
    expect(screen.queryByText(/waiting to be closed$/)).toBeNull();
    expect(listMonthsAwaitingClose).not.toHaveBeenCalled();
  });
});

describe('The written report of a closed month', () => {
  const show = (report: MonthReport, permissions?: typeof VIEWER, overrides = {}) =>
    renderScreen(<WrittenReport projectId="p1" month="2026-09" />, { getMonthReport: () => Promise.resolve(report), ...overrides }, permissions);

  it('shows the notes, the issues and who closed it; only admins may change the notes', async () => {
    show(frozenReport, VIEWER);
    expect(await screen.findByText('Brackets arrived late.')).toBeTruthy();
    expect(screen.getByText('Curtain wall brackets late')).toBeTruthy();
    expect(screen.getByText(/^Closed by Sara Admin/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change notes' })).toBeNull();
  });

  it('names the system when nobody confirmed', async () => {
    const auto = { version: 1, trigger: 'AUTO', reason: null, frozenAt: '2026-10-06T02:20:00.000Z', frozenBy: null } as const;
    show({ ...frozenReport, versions: [auto] });
    expect(await screen.findByText(/^Closed by the system/)).toBeTruthy();
  });

  it('changing closed notes needs a reason', async () => {
    const saveMonthReport = vi.fn(() => Promise.resolve(frozenReport));
    show(frozenReport, undefined, { saveMonthReport });
    fireEvent.click(await screen.findByRole('button', { name: 'Change notes' }));
    const dialog = await screen.findByRole('dialog');
    const save = within(dialog).getByRole('button', { name: 'Save as new version' });
    fireEvent.click(save);
    expect(saveMonthReport).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/^Reason/), { target: { value: 'The impact was missing' } });
    fireEvent.change(within(dialog).getByLabelText('Impact'), { target: { value: 'Five days.' } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(saveMonthReport).toHaveBeenCalledWith('p1', '2026-09', {
        text: { ...frozenReport.text, impactNotes: 'Five days.' },
        reason: 'The impact was missing',
      }),
    );
  });

  it('points an admin to the logs still open', async () => {
    show(draftReport);
    const link = await screen.findByRole('link', { name: 'Review and close them' });
    expect(link.getAttribute('href')).toBe('/month-end?project=p1&month=2026-09');
  });

  it('tells an admin that a closed month has a log that came later', async () => {
    show({ ...draftReport, versions: frozenReport.versions });
    expect(await screen.findByText(/This month was closed\. A log has new data for it/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Review and close them' })).toBeTruthy();
  });
});
