import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { SubcontractorKpis } from '@innovo/contracts';
import { ClosedSubcontractors } from './snapshot-tables';

afterEach(cleanup);

const firm = (n: number, over: Partial<SubcontractorKpis> = {}): SubcontractorKpis => ({
  key: `f${n}`, name: `Firm ${String(n).padStart(2, '0')}`, total: 100 - n, approved: 1, underReview: 1, reviseOrRejected: 0, overdue: 0, approvalRate: 0.5, ...over,
});
const firms = (count: number) => Array.from({ length: count }, (_, i) => firm(i + 1));

const table = () => screen.getByRole('table', { name: 'Subcontractors at month end' });
const names = () => within(table()).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]?.textContent);
const sortBy = (name: RegExp) => fireEvent.click(within(table()).getByRole('button', { name }));

describe('Subcontractors of a closed month', () => {
  it('shows 25 a page in the order of the report', () => {
    render(<ClosedSubcontractors rows={firms(30)} />);
    expect(names()).toHaveLength(25);
    expect(names()[0]).toBe('Firm 01');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(names()).toEqual(['Firm 26', 'Firm 27', 'Firm 28', 'Firm 29', 'Firm 30']);
  });

  it('sorts all the rows, not only the page, and goes back to the first page', () => {
    render(<ClosedSubcontractors rows={firms(30)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    sortBy(/^Total/);
    expect(names()).toHaveLength(25);
    expect(names()[0]).toBe('Firm 30');
    sortBy(/^Total/);
    expect(names()[0]).toBe('Firm 01');
  });

  it('puts a firm without a rate below 0 % and has no paging bar for a short list', () => {
    render(<ClosedSubcontractors rows={[firm(1, { approvalRate: 0 }), firm(2, { approvalRate: null }), firm(3)]} />);
    sortBy(/^Approval rate/);
    expect(names()).toEqual(['Firm 02', 'Firm 01', 'Firm 03']);
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });
});
