import type { Correction } from '@innovo/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VIEWER, renderConflicts, sessionMethods } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(cleanup);

const conflict: Correction = {
  id: 'c1',
  projectId: 'p1',
  submittalId: 's1',
  rowIdentity: { logType: 'SD', submittalRef: 'SD-ARC-001', rev: 0 },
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

const page = (items: Correction[]) => ({ items, page: 1, pageSize: 100, total: items.length, totalPages: 1 });

describe('correction conflicts', () => {
  it('lists the conflicts with the three values side by side', async () => {
    const listCorrections = vi.fn().mockResolvedValue(page([conflict]));
    renderConflicts({ listCorrections });
    const table = await screen.findByRole('table', { name: 'Open correction conflicts' });
    expect(within(table).getByText('SD-ARC-001 · Rev 0')).toBeTruthy();
    expect(within(table).getByText('Date returned')).toBeTruthy();
    expect(within(table).getByText('8 Sep 2026')).toBeTruthy();
    expect(within(table).getByText('10 Sep 2026')).toBeTruthy();
    expect(within(table).getByText('12 Sep 2026')).toBeTruthy();
    expect(listCorrections).toHaveBeenCalledWith('p1', { status: ['CONFLICT'], pageSize: 100 });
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
    renderConflicts({ ...sessionMethods(VIEWER) });
    expect(await screen.findByText('Only the Technical Manager can review corrections')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows an error with a retry', async () => {
    const listCorrections = vi.fn().mockRejectedValue(new Error('down'));
    renderConflicts({ listCorrections });
    expect(await screen.findByText('Could not load the conflicts', {}, { timeout: 4000 })).toBeTruthy();
  });
});
