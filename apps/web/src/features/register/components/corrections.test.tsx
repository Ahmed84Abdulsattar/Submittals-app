import type { Correction } from '@innovo/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { TECHNICAL_MANAGER, VIEWER, renderRegister, row, sessionMethods } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(cleanup);

const LONG_REASON = 'Consultant stamp was dated 2 Sep';

async function openRow(): Promise<HTMLElement> {
  const cell = await screen.findByText('SD-ARC-001');
  const tr = cell.closest('tr');
  if (!tr) throw new Error('row not found');
  fireEvent.keyDown(tr, { key: 'Enter' });
  return screen.findByRole('dialog', { name: 'SD-ARC-001' });
}

const created: Correction = {
  id: 'c9',
  projectId: 'p1',
  submittalId: 's1',
  rowIdentity: { logType: 'SD', submittalRef: 'SD-ARC-001', rev: 0 },
  sheet: 'SD Log',
  rowNumber: 12,
  field: 'title',
  excelValue: 'Door schedule',
  correctedValue: 'Door and frame schedule',
  reason: LONG_REASON,
  status: 'ACTIVE',
  resolution: null,
  conflictExcelValue: null,
  resolutionReason: null,
  createdBy: { id: 'u1', name: 'Test User' },
  createdAt: '2026-09-05T10:00:00.000Z',
  resolvedBy: null,
  resolvedAt: null,
};

function technicalManager(extra: Parameters<typeof renderRegister>[0] = {}) {
  return renderRegister({ ...sessionMethods(TECHNICAL_MANAGER), ...extra });
}

describe('who sees the correct action', () => {
  it('offers Correct on correctable Input fields only', async () => {
    technicalManager();
    const dialog = await openRow();
    expect(await within(dialog).findByRole('button', { name: 'Correct field: Title' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Correct field: Date returned' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Correct field: Overdue days' })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Correct field: Discipline' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Correct field: Status' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Correct field: Due date' })).toBeNull();
  });

  it('never shows it to other roles', async () => {
    renderRegister({ ...sessionMethods(VIEWER) });
    const dialog = await openRow();
    await within(dialog).findByText('Title');
    expect(within(dialog).queryByRole('button', { name: /^Correct field/ })).toBeNull();
  });

  it('hides it when the corrections kill switch is off', async () => {
    renderRegister({ ...sessionMethods(TECHNICAL_MANAGER, false) });
    const dialog = await openRow();
    await within(dialog).findByText('Title');
    expect(within(dialog).queryByRole('button', { name: /^Correct field/ })).toBeNull();
  });
});

describe('correcting a field', () => {
  async function openForm(name: string) {
    const dialog = await openRow();
    fireEvent.click(await within(dialog).findByRole('button', { name }));
    return screen.findByRole('dialog', { name: 'Correct field' });
  }

  it('requires a reason of at least 10 characters and sends nothing until it is given', async () => {
    const createCorrection = vi.fn().mockResolvedValue(created);
    technicalManager({ createCorrection });
    const form = await openForm('Correct field: Title');

    fireEvent.change(within(form).getByLabelText('New value'), { target: { value: 'Door and frame schedule' } });
    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: 'too short' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save correction' }));

    expect(await within(form).findByText('Give a reason of at least 10 characters.')).toBeTruthy();
    expect(createCorrection).not.toHaveBeenCalled();
  });

  it('sends the typed value and the reason, then closes', async () => {
    const createCorrection = vi.fn().mockResolvedValue(created);
    technicalManager({ createCorrection });
    const form = await openForm('Correct field: Title');
    expect(within(form).getByText('Door schedule')).toBeTruthy();

    fireEvent.change(within(form).getByLabelText('New value'), { target: { value: 'Door and frame schedule' } });
    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: LONG_REASON } });
    clickTwice(within(form).getByRole('button', { name: 'Save correction' }));

    await waitFor(() =>
      expect(createCorrection).toHaveBeenCalledWith('p1', 's1', {
        field: 'title',
        value: 'Door and frame schedule',
        reason: LONG_REASON,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Correct field' })).toBeNull());
    expect(createCorrection).toHaveBeenCalledTimes(1);
  });

  it('cannot be closed or changed while the correction is being saved', async () => {
    technicalManager({ createCorrection: () => new Promise<never>(() => undefined) });
    const form = await openForm('Correct field: Title');
    fireEvent.change(within(form).getByLabelText('New value'), { target: { value: 'Door and frame schedule' } });
    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: LONG_REASON } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save correction' }));
    await waitFor(() => expect(form.getAttribute('aria-busy')).toBe('true'));
    expect(within(form).getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);
    expect(within(form).getByLabelText('New value')).toHaveProperty('disabled', true);
    expect(within(form).getByLabelText(/Reason/)).toHaveProperty('disabled', true);
  });

  it('sends a date as an ISO date', async () => {
    const createCorrection = vi.fn().mockResolvedValue(created);
    technicalManager({ createCorrection });
    const form = await openForm('Correct field: Date returned');

    fireEvent.change(within(form).getByLabelText('New value'), { target: { value: '2026-09-10' } });
    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: LONG_REASON } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save correction' }));

    await waitFor(() =>
      expect(createCorrection).toHaveBeenCalledWith('p1', 's1', {
        field: 'dateReturned',
        value: '2026-09-10',
        reason: LONG_REASON,
      }),
    );
  });

  it('says at the field that a date returned cannot be before the date submitted', async () => {
    const detail = 'The date returned (2026-08-01) cannot be before the date submitted (2026-09-01)';
    const refused = { type: 'x', title: 'x', status: 400, code: 'VALIDATION_FAILED' as const, detail, errors: [{ path: '', message: detail, code: 'RETURNED_BEFORE_SUBMITTED' }] };
    const createCorrection = vi.fn().mockRejectedValue(new ApiError(400, '/corrections', refused));
    technicalManager({ createCorrection });
    const form = await openForm('Correct field: Date returned');
    fireEvent.change(within(form).getByLabelText('New value'), { target: { value: '2026-08-01' } });
    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: LONG_REASON } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save correction' }));
    expect(await within(form).findByText('The date returned cannot be before the date submitted (1 Sep 2026).')).toBeTruthy();
    expect(within(form).getByLabelText('New value').getAttribute('aria-invalid')).toBe('true');
    expect(within(form).queryByText(/Try again/)).toBeNull();
  });

  it('rejects a number that is not a whole count', async () => {
    const createCorrection = vi.fn();
    technicalManager({ createCorrection });
    const form = await openForm('Correct field: Overdue days');

    fireEvent.change(within(form).getByLabelText('New value'), { target: { value: '-3' } });
    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: LONG_REASON } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save correction' }));

    expect(await within(form).findByText('This value is not valid for the field.')).toBeTruthy();
    expect(createCorrection).not.toHaveBeenCalled();
  });

  it('explains a refusal from the server without showing its raw text', async () => {
    const problem = { type: 'x', title: 'Forbidden', status: 403, code: 'LOG_EDITS_DISABLED' } as const;
    const createCorrection = vi.fn().mockRejectedValue(new ApiError(403, '/corrections', problem));
    technicalManager({ createCorrection });
    const form = await openForm('Correct field: Title');

    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: LONG_REASON } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save correction' }));

    expect(await within(form).findByText('Corrections are switched off on this deployment.')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Correct field' })).toBeTruthy();
  });

  it('asks to try again when a sync of the log is running (409 SYNC_IN_PROGRESS, C1/C2)', async () => {
    const problem = { type: 'x', title: 'A sync is already running', status: 409, code: 'SYNC_IN_PROGRESS' } as const;
    const createCorrection = vi.fn().mockRejectedValue(new ApiError(409, '/corrections', problem));
    technicalManager({ createCorrection });
    const form = await openForm('Correct field: Title');

    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: LONG_REASON } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save correction' }));

    expect(await within(form).findByText(/A sync of this log is running\. Nothing was changed; try again in a moment\./)).toBeTruthy();
  });
});

describe('correction history', () => {
  const history: Correction = { ...created, id: 'c1' };
  const closed: Correction = {
    ...created,
    id: 'c0',
    status: 'RESOLVED',
    resolution: 'ACCEPT_EXCEL',
    resolvedBy: { id: 'u1', name: 'Test User' },
    resolvedAt: '2026-09-06T10:00:00.000Z',
  };
  const page = { items: [history, closed], page: 1, pageSize: 200, total: 2, totalPages: 1 };

  async function openHistory() {
    const dialog = await openRow();
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Corrections' }));
    return dialog;
  }

  it('shows who corrected what, when, old and new value and the reason', async () => {
    renderRegister({ ...sessionMethods(VIEWER), listRowCorrections: () => Promise.resolve(page) });
    const dialog = await openHistory();
    expect(await within(dialog).findAllByText('Door and frame schedule')).toHaveLength(2);
    expect(within(dialog).getAllByText(/Test User, 5 Sep 2026/)).toHaveLength(2);
    expect(within(dialog).getByText('Active')).toBeTruthy();
    expect(within(dialog).getByText('Resolved')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /^Withdraw/ })).toBeNull();
  });

  it('lets the Technical Manager withdraw an open correction with a reason', async () => {
    const withdrawCorrection = vi.fn().mockResolvedValue({ ...history, status: 'WITHDRAWN' });
    technicalManager({ listRowCorrections: () => Promise.resolve(page), withdrawCorrection });
    const dialog = await openHistory();

    fireEvent.click(await within(dialog).findByRole('button', { name: 'Withdraw correction: Title' }));
    const form = await screen.findByRole('dialog', { name: 'Withdraw correction' });
    fireEvent.click(within(form).getByRole('button', { name: 'Withdraw correction' }));
    expect(await within(form).findByText('Give a reason of at least 10 characters.')).toBeTruthy();
    expect(withdrawCorrection).not.toHaveBeenCalled();

    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: 'Excel was fixed by the engineer' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Withdraw correction' }));

    await waitFor(() =>
      expect(withdrawCorrection).toHaveBeenCalledWith('p1', 'c1', { reason: 'Excel was fixed by the engineer' }),
    );
  });

  it('cannot be closed or changed while the withdrawal is on its way', async () => {
    technicalManager({ listRowCorrections: () => Promise.resolve(page), withdrawCorrection: () => new Promise<never>(() => undefined) });
    const dialog = await openHistory();
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Withdraw correction: Title' }));
    const form = await screen.findByRole('dialog', { name: 'Withdraw correction' });
    fireEvent.change(within(form).getByLabelText(/Reason/), { target: { value: 'Excel was fixed by the engineer' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Withdraw correction' }));
    await waitFor(() => expect(form.getAttribute('aria-busy')).toBe('true'));
    expect(within(form).getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);
    expect(within(form).getByLabelText(/Reason/)).toHaveProperty('disabled', true);
  });

  it('says so when the row has no corrections', async () => {
    renderRegister({ ...sessionMethods(VIEWER) });
    const dialog = await openHistory();
    expect(await within(dialog).findByText('No corrections on this row.')).toBeTruthy();
  });

  it('keeps the row flagged as corrected in the table', async () => {
    const flagged = row({ correctedInApp: true });
    renderRegister({ listSubmittals: () => Promise.resolve({ items: [flagged], page: 1, pageSize: 50, total: 1, totalPages: 1 }) });
    expect(await screen.findByText('Corrected in app')).toBeTruthy();
  });
});
