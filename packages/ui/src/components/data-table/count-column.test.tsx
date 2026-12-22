import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { countColumn } from './count-column';
import { DataTable } from './data-table';

interface Line {
  id: string;
  name: string;
  approved: number;
  total: boolean;
}

const rows: Line[] = [
  { id: 'a', name: 'Facade', approved: 1234, total: false },
  { id: 'b', name: 'Doors', approved: 0, total: false },
  { id: 'all', name: 'All', approved: 1234, total: true },
];

describe('countColumn', () => {
  it('builds an end-aligned, sortable count column with the given id, header and width', () => {
    const column = countColumn<Line>({ id: 'approved', header: 'Approved', width: '7rem', value: (r) => r.approved });
    expect(column).toMatchObject({ id: 'approved', header: 'Approved', align: 'end', sortable: true, width: '7rem' });
    expect(countColumn<Line>({ id: 'x', header: 'X', value: () => 1, sortable: false }).sortable).toBe(false);
  });

  it('shows the count as in Excel, mutes a zero and emphasises the rows asked for', () => {
    const columns = [
      { id: 'name', header: 'Name', cell: (r: Line) => r.name },
      countColumn<Line>({ id: 'approved', header: 'Approved', value: (r) => r.approved, emphasis: (r) => (r.total ? 'font-semibold' : undefined) }),
    ];
    render(<DataTable caption="Lines" columns={columns} rows={rows} getRowId={(r) => r.id} />);
    const figure = (name: string) => screen.getByRole('row', { name: new RegExp(name) }).querySelector('.ui-figure');
    expect(figure('Facade')).toHaveAttribute('data-figure', '1,234');
    expect(figure('Facade')).not.toHaveClass('font-semibold');
    expect(figure('Doors')).toHaveClass('text-fg-zero');
    expect(figure('All')).toHaveClass('font-semibold');
  });
});
