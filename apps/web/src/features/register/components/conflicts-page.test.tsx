import type { Correction } from '@innovo/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerHref } from '@/shared/navigation';
import { dayIn } from '@/shared/session';
import { currentMonth } from '../lib/export-period';
import { VIEWER, renderConflicts, sessionMethods } from '../test/harness';
import { currentSearch } from '../test/navigation-mock';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(cleanup);

const conflict: Correction = {
  id: 'c1',
  projectId: 'p1',
  submittalId: 's1',
  rowIdentity: { logType: 'SD', submittalRef: 'SD-ARC-001', rev: 0 },
  sheet: 'SD Log',
  rowNumber: 12,
  field: 'dateReturned',
  excelValue: '2026-09-08',
  correctedValue: '2026-09-10',
  reason: 'Stamp date was misread',
  status: 'CONFLICT',
  resolution: null,
  conflictExcelValue: '2026-09-12',
  resolutionReason: null,
  createdBy: { id: 'u1', name: 'Test User' },
  createdAt: '2026-09-05T10:00:00.000Z',
  resolvedBy: null,
  resolvedAt: null,
};

const page = (items: Correction[], total = items.length) => ({ items, page: 1, pageSize: 25, total, totalPages: Math.ceil(total / 25) });
const inForce: Correction = { ...conflict, id: 'c2', status: 'ACTIVE', conflictExcelValue: null };
const ENGINEER = sessionMethods(VIEWER);

describe('correction conflicts', () => {
  it('shows the trail Register > Corrections, the register step on the project in view', async () => {
    renderConflicts({ listCorrections: () => Promise.resolve(page([])) });
    const trail = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Register' }).getAttribute('href')).toBe(registerHref({ projectId: 'p1' }));
    expect(within(trail).getByText('Corrections').getAttribute('aria-current')).toBe('page');
  });

  it('lists the conflicts with the three values side by side', async () => {
    const listCorrections = vi.fn().mockResolvedValue(page([conflict]));
    renderConflicts({ listCorrections });
    const table = await screen.findByRole('table', { name: 'Open correction conflicts' });
    expect(within(table).getByRole('link', { name: /^SD-ARC-001\s*Rev 0, open in the register$/ }).getAttribute('href')).toBe(
      registerHref({ projectId: 'p1', logType: 'SD', openId: 's1' }),
    );
    expect(within(table).getByText('SD Log, row 12')).toBeTruthy();
    expect(within(table).getByText('Date returned')).toBeTruthy();
    expect(within(table).getByText('8 Sep 2026')).toBeTruthy();
    expect(within(table).getByText('10 Sep 2026')).toBeTruthy();
    expect(within(table).getByText('12 Sep 2026')).toBeTruthy();
    expect(listCorrections).toHaveBeenCalledWith('p1', { status: ['CONFLICT'], page: 1, pageSize: 25 });
  });

  it('keeps the correction after a confirmation', async () => {
    const resolveCorrection = vi.fn().mockResolvedValue({ ...conflict, status: 'ACTIVE' });
    renderConflicts({ listCorrections: () => Promise.resolve(page([conflict])), resolveCorrection });
    fireEvent.click(await screen.findByRole('button', { name: 'Keep correction: Date returned on SD-ARC-001' }));
    const form = await screen.findByRole('dialog', { name: 'Keep the correction' });

    fireEvent.change(within(form).getByLabelText(/Note/), { target: { value: 'Engineer confirmed' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm' }));

    await waitFor(() =>
      expect(resolveCorrection).toHaveBeenCalledWith('p1', 'c1', { decision: 'KEEP_CORRECTION', reason: 'Engineer confirmed' }),
    );
  });

  it('cannot be closed or changed while the decision is on its way', async () => {
    renderConflicts({ listCorrections: () => Promise.resolve(page([conflict])), resolveCorrection: () => new Promise<never>(() => undefined) });
    fireEvent.click(await screen.findByRole('button', { name: 'Keep correction: Date returned on SD-ARC-001' }));
    const form = await screen.findByRole('dialog', { name: 'Keep the correction' });
    fireEvent.click(within(form).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(form.getAttribute('aria-busy')).toBe('true'));
    expect(within(form).getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);
    expect(within(form).getByLabelText(/Note/)).toHaveProperty('disabled', true);
  });

  it('accepts the Excel value without a note', async () => {
    const resolveCorrection = vi.fn().mockResolvedValue({ ...conflict, status: 'RESOLVED' });
    renderConflicts({ listCorrections: () => Promise.resolve(page([conflict])), resolveCorrection });
    fireEvent.click(await screen.findByRole('button', { name: 'Accept Excel: Date returned on SD-ARC-001' }));
    const form = await screen.findByRole('dialog', { name: 'Accept the Excel value' });

    fireEvent.click(within(form).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(resolveCorrection).toHaveBeenCalledWith('p1', 'c1', { decision: 'ACCEPT_EXCEL' }));
  });

  it('disables the decisions while the kill switch is off', async () => {
    renderConflicts({ ...sessionMethods(['submittals:read', 'submittal:correct'], false), listCorrections: () => Promise.resolve(page([conflict])) });
    const keep = await screen.findByRole('button', { name: 'Keep correction: Date returned on SD-ARC-001' });
    expect(keep.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/switched off on this deployment/)).toBeTruthy();
  });

  it('says so when nothing is in conflict', async () => {
    renderConflicts({ listCorrections: () => Promise.resolve(page([])) });
    expect(await screen.findByText('No open conflicts')).toBeTruthy();
  });

  it('is for the Technical Manager only', async () => {
    renderConflicts(ENGINEER, 'project=p1&tab=conflicts');
    expect(await screen.findByText('Only the Technical Manager decides conflicts')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows an error with a retry', async () => {
    const listCorrections = vi.fn().mockRejectedValue(new Error('down'));
    renderConflicts({ listCorrections });
    expect(await screen.findByText('Could not load the conflicts', {}, { timeout: 4000 })).toBeTruthy();
  });
});

describe('corrections in force and history', () => {
  it('opens on the corrections in force for who only reads: values, reason, who, sheet and row, no action', async () => {
    const listCorrections = vi.fn().mockResolvedValue(page([inForce]));
    renderConflicts({ ...ENGINEER, listCorrections });
    const table = await screen.findByRole('table', { name: 'Corrections in force' });
    for (const value of ['8 Sep 2026', '10 Sep 2026', 'Stamp date was misread', 'SD Log, row 12']) expect(within(table).getByText(value)).toBeTruthy();
    expect(within(table).queryByRole('button')).toBeNull();
    expect(listCorrections).toHaveBeenCalledWith('p1', { status: ['ACTIVE'], page: 1, pageSize: 25 });
  });

  it('lets the Technical Manager withdraw one', async () => {
    renderConflicts({ listCorrections: () => Promise.resolve(page([inForce])) }, 'project=p1&tab=inForce');
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw correction: Date returned on SD-ARC-001' }));
    expect(await screen.findByRole('dialog', { name: 'Withdraw correction' })).toBeTruthy();
  });

  it('shows how a closed correction ended, and pages at 25', async () => {
    const closed: Correction = { ...conflict, status: 'RESOLVED', resolution: 'ACCEPT_EXCEL', resolvedBy: { id: 'u1', name: 'Test User' }, resolvedAt: '2026-09-20T10:00:00.000Z', sheet: null, rowNumber: null };
    const listCorrections = vi.fn().mockResolvedValue(page([closed], 30));
    renderConflicts({ listCorrections });
    fireEvent.click(await screen.findByRole('tab', { name: 'History' }));
    const table = await screen.findByRole('table', { name: 'Closed corrections' });
    expect(within(table).getByText('Excel value accepted')).toBeTruthy();
    expect(within(table).getByText('No longer in the Excel')).toBeTruthy();
    expect(currentSearch().get('tab')).toBe('history');
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(listCorrections).toHaveBeenLastCalledWith('p1', { status: ['RESOLVED', 'WITHDRAWN'], page: 2, pageSize: 25 }));
  });

  it('lists every project when none is chosen, with its code, and exports the list in view of ONE project', async () => {
    const listPortfolioCorrections = vi.fn().mockResolvedValue(page([inForce]));
    const exportCorrections = vi.fn().mockResolvedValue(new Blob(['xlsx']));
    const downloads: string[] = [];
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function record(this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    renderConflicts({ ...ENGINEER, listPortfolioCorrections, exportCorrections }, '');
    const table = await screen.findByRole('table', { name: 'Corrections in force' });
    expect(within(table).getByText('i128')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));

    const dialog = await screen.findByRole('dialog', { name: 'Export corrections' });
    // The only project the caller can see is preset.
    expect((await within(dialog).findByRole('combobox', { name: 'Project' })).getAttribute('data-value')).toBe('p1');
    expect(within(dialog).getByText('Current filters apply: List: In force')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Months' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }));

    const month = currentMonth(dayIn('Asia/Dubai', new Date()) ?? '');
    await waitFor(() => expect(exportCorrections).toHaveBeenCalledWith('p1', { status: ['ACTIVE'], fromMonth: month, toMonth: month }));
    await waitFor(() => expect(downloads).toEqual([`i128-corrections-${month}.xlsx`]));
    click.mockRestore();
  });
});
