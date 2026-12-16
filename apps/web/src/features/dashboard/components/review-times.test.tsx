import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReviewTimes } from '@innovo/contracts';
import { ReviewTimesCard } from './review-times';

afterEach(cleanup);

const none = { answered: 0, averageDays: null, inTime: { count: 0, rate: null } };
const times: ReviewTimes = {
  all: { answered: 12, averageDays: 11.25, inTime: { count: 9, rate: 0.75 } },
  rev0: { answered: 10, averageDays: 12.04, inTime: { count: 8, rate: 0.8 }, allowedDays: 14 },
  resubmission: { answered: 2, averageDays: 7.3, inTime: { count: 1, rate: 0.5 }, allowedDays: null },
  byDiscipline: [{ key: 'arc', label: 'ARC', answered: 12, averageDays: 11.25, inTime: { count: 9, rate: 0.75 } }],
  undated: 3,
};

describe('ReviewTimesCard', () => {
  it('shows the average, the allowed days and the share in time, by revision', () => {
    render(<ReviewTimesCard times={times} />);
    expect(screen.getByText('11.3 days on average, 75.0% answered in time.')).toBeTruthy();
    const rows = within(screen.getByRole('table', { name: 'Consultant review time' })).getAllByRole('row').map((r) => r.textContent);
    expect(rows).toContain('First submission (Rev 0)14 days allowed12.0 days80.0%8 of 10');
    expect(rows).toContain('ResubmissionsAllowed days differ by project7.3 days50.0%1 of 2');
    expect(screen.getByText(/3 answered without usable dates are left out/)).toBeTruthy();
  });

  it('keeps the row per discipline behind a button, so the card answers in two rows', () => {
    render(<ReviewTimesCard times={times} />);
    const texts = () => within(screen.getByRole('table', { name: 'Consultant review time' })).getAllByRole('row').map((r) => r.textContent);
    expect(texts()).not.toContain('ARC11.3 days75.0%9 of 12');
    const more = screen.getByRole('button', { name: 'Show by discipline (1)' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(texts()).toContain('ARC11.3 days75.0%9 of 12');
    expect(texts()).toContain('By discipline');
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(texts()).not.toContain('ARC11.3 days75.0%9 of 12');
  });

  it('has no button when no discipline was answered', () => {
    render(<ReviewTimesCard times={{ ...times, byDiscipline: [] }} />);
    expect(screen.queryByRole('button', { name: /Show by discipline/ })).toBeNull();
  });

  it('says so when nothing was answered', () => {
    render(<ReviewTimesCard times={{ ...times, all: none }} />);
    expect(screen.getByText('No answers with both dates in this selection yet.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
