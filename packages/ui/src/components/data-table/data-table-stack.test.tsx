import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from './data-table';
import type { Column } from './types';

interface Row {
  id: string;
  date: string;
  ref: string;
  total: number;
  code: string;
}

const rows: Row[] = [
  { id: '1', date: '19 Oct 2026', ref: 'ARC-0001', total: 5, code: 'i125' },
  { id: '2', date: '20 Oct 2026', ref: 'ARC-0002', total: 6, code: 'i128' },
];

const columns: Column<Row>[] = [
  { id: 'date', header: 'Planned date', cell: (r) => r.date },
  { id: 'ref', header: 'Ref', cell: (r) => r.ref, sortable: true, stack: 'title' },
  { id: 'total', header: 'Total', cell: (r) => r.total, align: 'end' },
  { id: 'code', header: 'Project', cell: (r) => r.code, stack: 'hide' },
];

const base = { caption: 'Look-ahead', columns, rows, getRowId: (r: Row) => r.id };
const css = readFileSync(resolve(__dirname, '../../data-table-stack.css'), 'utf8');

describe('DataTable stacked rows (phones)', () => {
  it('marks the table, names each cell by its column and heads the block with the title column', () => {
    render(<DataTable {...base} stacked onRowClick={vi.fn()} />);
    const table = screen.getByRole('table');
    expect(table).toHaveClass('ui-stack');
    expect(table.getAttribute('data-sortable')).toBe('true');
    const cells = within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('cell', { hidden: true });
    expect(cells.map((c) => c.getAttribute('data-label'))).toEqual(['Planned date', 'Ref', 'Total', 'Project', null]);
    expect(cells.map((c) => c.getAttribute('data-stack'))).toEqual([null, 'title', null, 'hide', null]);
    expect(cells[4]).toHaveClass('ui-stack-chevron');
  });

  it('shows only the empty state when there is no row (its head is hidden, so a table would hold no row)', () => {
    render(<DataTable {...base} rows={[]} stacked />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('No results')).toBeTruthy();
  });

  it('heads the block with the first column when none is marked, and says when nothing can be sorted', () => {
    const plain: Column<Row>[] = columns.map((c) => ({ id: c.id, header: c.header, cell: c.cell }));
    render(<DataTable {...base} columns={plain} stacked />);
    expect(screen.getByRole('table').getAttribute('data-sortable')).toBe('false');
    const cells = within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('cell');
    expect(cells.map((c) => c.getAttribute('data-stack'))).toEqual(['title', null, null, null]);
  });

  it('keeps the table semantics by naming the roles, which a changed CSS display can drop', () => {
    render(<DataTable {...base} stacked groupBy={(r) => ({ id: r.code, label: r.code })} />);
    expect(screen.getByRole('table').getAttribute('role')).toBe('table');
    expect(screen.getAllByRole('rowgroup').every((g) => g.getAttribute('role') === 'rowgroup')).toBe(true);
    expect(screen.getAllByRole('row').every((r) => r.getAttribute('role') === 'row')).toBe(true);
    expect(screen.getAllByRole('columnheader').every((h) => h.getAttribute('role') === 'columnheader')).toBe(true);
    expect(screen.getAllByRole('rowheader')).toHaveLength(2);
  });

  it('leaves a table that never stacks as it was: no roles, labels or class', () => {
    render(<DataTable {...base} />);
    const table = screen.getByRole('table');
    expect(table).not.toHaveClass('ui-stack');
    expect(table.hasAttribute('role')).toBe(false);
    expect(screen.getAllByRole('cell').some((c) => c.hasAttribute('data-label') || c.hasAttribute('role'))).toBe(false);
  });

  it('sorts from one line: a select of the sortable columns and a direction button, both named', () => {
    const onSortChange = vi.fn();
    const { rerender } = render(<DataTable {...base} stacked sort={null} onSortChange={onSortChange} />);
    const select = screen.getByRole('combobox', { name: 'Sort by' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Default order', 'Ref']);
    const direction = screen.getByRole('button', { name: 'Ascending. Change to descending' });
    expect(direction).toBeDisabled();
    fireEvent.change(select, { target: { value: 'ref' } });
    expect(onSortChange).toHaveBeenLastCalledWith({ columnId: 'ref', direction: 'asc' });
    rerender(<DataTable {...base} stacked sort={{ columnId: 'ref', direction: 'asc' }} onSortChange={onSortChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ascending. Change to descending' }));
    expect(onSortChange).toHaveBeenLastCalledWith({ columnId: 'ref', direction: 'desc' });
    rerender(<DataTable {...base} stacked sort={{ columnId: 'ref', direction: 'desc' }} onSortChange={onSortChange} />);
    expect(screen.getByRole('button', { name: 'Descending. Change to ascending' })).toBeEnabled();
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value: '' } });
    expect(onSortChange).toHaveBeenLastCalledWith(null);
  });

  it('has no sort line for a table that cannot be sorted or does not stack', () => {
    const plain: Column<Row>[] = columns.map((c) => ({ id: c.id, header: c.header, cell: c.cell }));
    const { rerender } = render(<DataTable {...base} columns={plain} stacked />);
    expect(screen.queryByRole('combobox', { name: 'Sort by' })).toBeNull();
    rerender(<DataTable {...base} />);
    expect(screen.queryByRole('combobox', { name: 'Sort by' })).toBeNull();
  });

  it('marks a compact table, whose columns stand 10 px apart from 640 px up', () => {
    render(<DataTable {...base} density="compact" />);
    expect(screen.getByRole('table')).toHaveClass('ui-compact');
    const tableCss = readFileSync(resolve(__dirname, '../../data-table.css'), 'utf8');
    expect(tableCss).toMatch(/table\.ui-compact > :is\(thead, tbody\) > tr > :is\(td, th\):not\(\.ui-stack-chevron\) \{\s*padding-inline: 10px;/);
  });

  it('stacks only below 640 px, swaps the header row for the sort line and labels each line from data-label', () => {
    expect(css).toContain('@media (max-width: 639.98px)');
    expect(css).toMatch(/\.ui-stack-sort \{\s*display: none;\s*\}\s*@media/);
    expect(css).toMatch(/table\.ui-stack > thead \{\s*display: none;/);
    expect(css).toMatch(/td\[data-label\]::after \{\s*content: attr\(data-label\);/);
    expect(css).toMatch(/td\[data-stack='hide'\] \{\s*display: none;/);
  });

  it('lets a stacked cell grow with its text: the fixed row height of the table does not apply on phones', () => {
    const tableCss = readFileSync(resolve(__dirname, '../../data-table.css'), 'utf8');
    // The heights this must undo, and the rule that outweighs both of them (tr.ui-row + table.ui-stack).
    expect(tableCss).toMatch(/\.ui-row > td \{\s*block-size: 3rem;/);
    expect(tableCss).toMatch(/table\.ui-compact \.ui-row > td \{\s*block-size: 2\.5rem;/);
    const phone = css.slice(css.indexOf('@media (max-width: 639.98px)'));
    expect(phone).toMatch(/table\.ui-stack > tbody > tr\.ui-row > td \{\s*block-size: auto;\s*min-block-size: 1\.75rem;\s*\}/);
  });
});
