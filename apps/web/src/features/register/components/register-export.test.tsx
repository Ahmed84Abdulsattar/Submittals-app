import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addMonths } from '@innovo/domain';
import { ApiError } from '@/shared/api';
import { chooseOption, optionsOf } from '@/shared/test/choose-option';
import { dayIn } from '@/shared/session';
import { currentMonth } from '../lib/export-period';
import { renderRegister } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

const downloads: string[] = [];
const month = currentMonth(dayIn('Asia/Dubai', new Date()) ?? '');

beforeEach(() => {
  downloads.length = 0;
  URL.createObjectURL = vi.fn(() => 'blob:register');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openDialog(): Promise<HTMLElement> {
  await screen.findByText('SD-ARC-001');
  fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
  return screen.findByRole('dialog', { name: 'Export to Excel' });
}

const exportIn = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Export' });

describe('export dialog of one project', () => {
  it('shows the project, the log and the filters, and exports the whole project with them, without paging', async () => {
    const exportSubmittals = vi.fn().mockResolvedValue(new Blob(['xlsx']));
    renderRegister({ exportSubmittals }, 'project=p1&discipline=ARC&page=2');
    const dialog = await openDialog();

    expect(within(dialog).getByText('i128 · Project i128')).toBeTruthy();
    expect(within(dialog).queryByRole('combobox', { name: 'Project' })).toBeNull();
    expect(within(dialog).getByText('Log: Shop Drawings')).toBeTruthy();
    expect(within(dialog).getByText('Current filters apply: Discipline: ARC')).toBeTruthy();
    expect(within(dialog).getByRole('radio', { name: 'Whole project' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(exportIn(dialog));

    await waitFor(() => expect(downloads).toEqual(['i128-SD-all.xlsx']));
    expect(exportSubmittals).toHaveBeenCalledWith('p1', { logType: 'SD', discipline: ['ARC'] });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('exports whole months: the current month in both pickers, To never before From', async () => {
    const exportSubmittals = vi.fn().mockResolvedValue(new Blob(['xlsx']));
    renderRegister({ exportSubmittals }, 'project=p1');
    const dialog = await openDialog();
    expect(within(dialog).getByText('No filters')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Months' }));
    const from = within(dialog).getByRole('combobox', { name: 'From' });
    const to = within(dialog).getByRole('combobox', { name: 'To' });
    expect(from.getAttribute('data-value')).toBe(month);
    expect(to.getAttribute('data-value')).toBe(month);
    expect(optionsOf(to)).toHaveLength(1);
    fireEvent.click(exportIn(dialog));

    await waitFor(() => expect(downloads).toEqual([`i128-SD-${month}.xlsx`]));
    expect(exportSubmittals).toHaveBeenCalledWith('p1', { logType: 'SD', fromMonth: month, toMonth: month });
  });

  it('offers To from the chosen From on, and exports From–To', async () => {
    const exportSubmittals = vi.fn().mockResolvedValue(new Blob(['xlsx']));
    renderRegister({ exportSubmittals }, 'project=p1');
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Months' }));
    const from = within(dialog).getByRole('combobox', { name: 'From' });
    expect(optionsOf(from)).toHaveLength(36);
    chooseOption(from, addMonths(month, -2));
    expect(optionsOf(within(dialog).getByRole('combobox', { name: 'To' }))).toHaveLength(3);
    fireEvent.click(exportIn(dialog));
    await waitFor(() => expect(exportSubmittals).toHaveBeenCalledWith('p1', { logType: 'SD', fromMonth: addMonths(month, -2), toMonth: month }));
    expect(downloads).toEqual([`i128-SD-${addMonths(month, -2)}_to_${month}.xlsx`]);
  });

  it('leaves the Date submitted filter out and says so', async () => {
    const exportSubmittals = vi.fn().mockResolvedValue(new Blob(['xlsx']));
    renderRegister({ exportSubmittals }, 'project=p1&from=2026-01-01&to=2026-02-28');
    const dialog = await openDialog();
    expect(within(dialog).getByText('The Date submitted filter does not apply: the months chosen here do.')).toBeTruthy();
    expect(within(dialog).getByText('No filters')).toBeTruthy();
    fireEvent.click(exportIn(dialog));
    await waitFor(() => expect(exportSubmittals).toHaveBeenCalledWith('p1', { logType: 'SD' }));
  });

  it('keeps the dialog open with the reason when the export fails, and says the server is busy for SERVICE_BUSY', async () => {
    const busy = new ApiError(503, '/export', { type: 'about:blank', title: 'Service busy', status: 503, code: 'SERVICE_BUSY', detail: 'Retry in 5 s' });
    const exportSubmittals = vi.fn().mockRejectedValueOnce(new Error('boom')).mockRejectedValueOnce(busy);
    renderRegister({ exportSubmittals }, 'project=p1');
    const dialog = await openDialog();

    fireEvent.click(exportIn(dialog));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('Export failed. The file could not be created. Try again.');
    fireEvent.click(exportIn(dialog));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toBe('Export failed. The server is busy. Try again in a moment.'),
    );
    expect(downloads).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: 'Export to Excel' })).toBeTruthy();
  });
});
