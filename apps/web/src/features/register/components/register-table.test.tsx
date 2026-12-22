import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentSearch } from '../test/navigation-mock';
import { approvedRow, pageOf, renderRegister, row } from '../test/harness';
import { chooseOption, optionsOf } from '@/shared/test/choose-option';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(cleanup);

describe('register table', () => {
  it('lists rows with a status badge and the Overdue Days from the API', async () => {
    renderRegister();
    expect(await screen.findByText('SD-ARC-001')).toBeTruthy();
    expect(screen.getByText('SD-STR-002')).toBeTruthy();
    expect(screen.getByLabelText('UR, Under Review')).toBeTruthy();
    expect(screen.getByLabelText('B, Approved as Noted')).toBeTruthy();
    expect(screen.getByRole('cell', { name: '5' })).toBeTruthy();
    // Submitted · Returned in one short cell, the full dates read out (no hover-only tooltip).
    expect(screen.getAllByText(/^Submitted 1 Sep 2026 · Returned/)).toHaveLength(2);
    const dates = screen.getByText('Submitted 1 Sep 2026 · Returned 10 Sep 2026');
    expect(dates.className).toContain('sr-only');
    expect(dates.parentElement?.textContent).toContain('1 Sep · 10 Sep');
    expect(dates.parentElement?.hasAttribute('title')).toBe(false);
    // Time in state, from the API's days under review.
    const days = screen.getByText('14 days under review');
    expect(days.className).toContain('sr-only');
    expect(days.parentElement?.textContent).toContain('14\u00a0d');
    expect(days.parentElement?.hasAttribute('title')).toBe(false);
  });

  it('shows the overdue days in rejected ink only when above zero, zeros muted', async () => {
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([row(), row({ id: 's3', submittalRef: 'SD-ARC-003', overdueDays: 0 })])) });
    await screen.findByText('SD-ARC-003');
    expect(screen.getByText('5').className).toContain('text-rejected');
    expect(screen.getByText('0').className).toContain('text-fg-zero');
  });

  it('shows a planned date, muted, for a row not submitted yet', async () => {
    const planned = row({ dateSubmitted: null, plannedSubmissionDate: '2026-10-03', daysUnderReview: null, status: 'NS' });
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([planned])) });
    expect(await screen.findByText('Planned 3 Oct')).toBeTruthy();
  });

  it('shows the filtered total with a thousands separator', async () => {
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([row()], 1, 1695)) });
    await screen.findByText('SD-ARC-001');
    const total = screen.getByTestId('register-total');
    expect(total.textContent).toBe('1,695 submittals');
    // Under the table, not in the page header, which names no project (the scope bar does).
    expect(total.closest('header')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Register' }).closest('header')?.textContent).not.toContain('Project i128');
    const table = screen.getByRole('table', { name: 'Submittal register' });
    expect(table.compareDocumentPosition(total) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('uses the singular for a single match', async () => {
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([row()])) });
    await screen.findByText('SD-ARC-001');
    expect(screen.getByTestId('register-total').textContent).toBe('1 submittal');
  });

  it('shows a loading state while the first page is on its way', async () => {
    renderRegister({ listSubmittals: () => new Promise(() => undefined) });
    const table = await screen.findByRole('table', { name: 'Submittal register' });
    expect(table.getAttribute('aria-busy')).toBe('true');
  });

  it('invites the user to import when the register is empty', async () => {
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([])) });
    expect(await screen.findByText('No submittals yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Import the engineering log' }).getAttribute('href')).toBe('/import');
  });

  it('says so when filters match nothing', async () => {
    renderRegister({ listSubmittals: () => Promise.resolve(pageOf([])) }, 'status=B');
    expect(await screen.findByText('No submittals match these filters')).toBeTruthy();
    // Beside a table: no rings.
    expect(document.querySelector('.ui-empty-rings')).toBeNull();
    // The empty state offers its own Clear filters next to the chips' one.
    const clear = screen.getAllByRole('button', { name: 'Clear filters' });
    expect(clear.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(clear[clear.length - 1] as HTMLElement);
    await waitFor(() => expect(currentSearch().get('status')).toBeNull());
  });

  it('shows an error with a retry that loads the rows', async () => {
    const listSubmittals = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals });
    expect(await screen.findByText('Could not load the register', {}, { timeout: 4000 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('SD-ARC-001')).toBeTruthy();
  });
});

describe('register filters, sort and paging', () => {
  it('filters by status, keeps it in the URL and goes back to page 1', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row(), approvedRow], 1, 120));
    renderRegister({ listSubmittals }, 'page=3');
    await screen.findByText('SD-ARC-001');

    chooseOption(screen.getByLabelText('Status'), 'B');

    // Page 1 is the default, so it is dropped from the URL and from the query.
    await waitFor(() => expect(listSubmittals).toHaveBeenLastCalledWith('p1', { logType: 'SD', status: ['B'] }));
    expect(currentSearch().get('status')).toBe('B');
    expect(currentSearch().get('page')).toBeNull();
  });

  it('offers the log, discipline and status options of the project', async () => {
    renderRegister();
    await screen.findByText('SD-ARC-001');
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const discipline = screen.getByLabelText('Discipline') as HTMLInputElement;
    await waitFor(() => expect(discipline.disabled).toBe(false));
    expect(optionsOf(discipline)).toContain('STR');
    expect(optionsOf(screen.getByLabelText('Status'))).toContain('Revise and Resubmit (C)');
    expect(screen.getByRole('radio', { name: 'Materials' })).toBeTruthy();
  });

  it('searches after a short pause', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals });
    await screen.findByText('SD-ARC-001');

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'door' } });

    await waitFor(() => expect(listSubmittals).toHaveBeenLastCalledWith('p1', expect.objectContaining({ q: 'door' })));
    expect(currentSearch().get('q')).toBe('door');
  });

  it('sorts by the clicked column through the API sort field', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()]));
    renderRegister({ listSubmittals });
    await screen.findByText('SD-ARC-001');

    fireEvent.click(screen.getByRole('button', { name: /Submitted/ }));

    await waitFor(() =>
      expect(listSubmittals).toHaveBeenLastCalledWith(
        'p1',
        expect.objectContaining({ sort: { field: 'dateSubmitted', direction: 'asc' } }),
      ),
    );
  });

  it('moves to the next page', async () => {
    const listSubmittals = vi.fn().mockResolvedValue(pageOf([row()], 1, 120));
    renderRegister({ listSubmittals });
    await screen.findByText('SD-ARC-001');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() => expect(listSubmittals).toHaveBeenLastCalledWith('p1', expect.objectContaining({ page: 2 })));
    expect(currentSearch().get('page')).toBe('2');
  });
});
