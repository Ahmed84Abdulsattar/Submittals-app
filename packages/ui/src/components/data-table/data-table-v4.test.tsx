import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from './data-table';
import type { Column, SortState } from './types';

interface Row {
  id: string;
  ref: string;
  title: string;
  overdue: number;
  project: string;
}

const rows: Row[] = [
  { id: '1', ref: 'ARC-0001', title: 'Curtain wall shop drawings for the podium levels', overdue: 0, project: 'i125' },
  { id: '2', ref: 'ARC-0002', title: 'Lobby finishes', overdue: 4, project: 'i125' },
  { id: '3', ref: 'STR-0001', title: 'Rebar', overdue: 0, project: 'i128' },
];

const columns: Column<Row>[] = [
  { id: 'ref', header: 'Ref', cell: (r) => r.ref, width: '9rem', sortable: true },
  { id: 'title', header: 'Title', cell: (r) => r.title, clamp: 2, cellTitle: (r) => r.title },
  { id: 'project', header: 'Project', cell: (r) => r.project, truncate: true, hideBelow: 'xl', width: '6rem' },
  { id: 'overdue', header: 'Overdue', cell: (r) => r.overdue, muteZero: true, align: 'end', width: '5rem' },
];

const css = readFileSync(resolve(__dirname, '../../data-table.css'), 'utf8');

const base = { caption: 'Register', columns, rows, getRowId: (r: Row) => r.id };

describe('DataTable v4', () => {
  it('fits its card with layout="fixed": column widths, a min width, and the flex column takes the rest', () => {
    render(<DataTable {...base} layout="fixed" minTableWidth="56rem" />);
    const table = screen.getByRole('table');
    expect(table).toHaveClass('table-fixed');
    expect(table.style.minWidth).toBe('56rem');
    expect(screen.getByRole('columnheader', { name: /Ref/ }).style.width).toBe('9rem');
    expect(screen.getByRole('columnheader', { name: 'Title' }).style.width).toBe('');
  });

  it('hides a column below its breakpoint, clamps and truncates with the full text as a tooltip', () => {
    render(<DataTable {...base} />);
    expect(screen.getByRole('columnheader', { name: 'Project' })).toHaveClass('max-xl:hidden');
    expect(screen.getAllByRole('cell', { name: 'i125' })[0]).toHaveClass('max-xl:hidden');
    const title = screen.getByText('Lobby finishes');
    expect(title).toHaveClass('ui-clamp');
    expect(title).toHaveAttribute('title', 'Lobby finishes');
    expect(screen.getByText('i128')).toHaveClass('truncate');
  });

  it('zero-widths the trailing grid columns a hidden column leaves behind (grouped tables at 360)', () => {
    const { container } = render(
      <DataTable {...base} columns={[...columns.slice(0, 3), ...columns.slice(3, 4).map((col) => ({ ...col, hideBelow: 'md' as const }))]} groupBy={(r) => ({ id: r.project, label: r.project })} />,
    );
    const cols = [...container.querySelectorAll('col')].map((c) => c.className);
    // Cells hidden with display:none leave the grid, the visible ones pack to the start: the LAST cols collapse,
    // the very last below the largest breakpoint (xl), the one before it below md.
    expect(cols).toEqual(['', '', 'max-md:w-0', 'max-xl:w-0']);
  });

  it('mutes zero counts so the eye lands on the non-zero cells', () => {
    render(<DataTable {...base} />);
    const [first] = screen.getAllByRole('row').slice(1);
    expect(within(first as HTMLElement).getByText('0')).toHaveClass('text-fg-zero');
    expect(screen.getByText('4')).not.toHaveClass('text-fg-zero');
  });

  it('marks rows for FLIP and inserts a group header row where each group starts', () => {
    render(<DataTable {...base} groupBy={(r) => ({ id: r.project, label: `Project ${r.project}` })} />);
    expect(screen.getAllByRole('columnheader', { name: /^Project i12/ })).toHaveLength(2);
    expect(screen.getByRole('columnheader', { name: 'Project i125' })).toHaveAttribute('scope', 'colgroup');
    expect(screen.getByText('ARC-0001').closest('tr')).toHaveAttribute('data-flip-key', '1');
  });

  it('expands a row inline and asks to expand or collapse with the arrow keys', () => {
    const onExpandedChange = vi.fn();
    render(
      <DataTable
        {...base}
        renderExpansion={(r) => <p>Ribbon of {r.ref}</p>}
        expandedRowIds={['2']}
        onExpandedChange={onExpandedChange}
      />,
    );
    expect(screen.getByText('Ribbon of ARC-0002')).toBeInTheDocument();
    expect(screen.queryByText('Ribbon of ARC-0001')).toBeNull();
    const row = screen.getByText('ARC-0001').closest('tr') as HTMLElement;
    // A plain table row may not carry aria-expanded (axe aria-conditional-attr); the cell's button does.
    expect(row).not.toHaveAttribute('aria-expanded');
    fireEvent.keyDown(row, { key: 'ArrowRight' });
    expect(onExpandedChange).toHaveBeenCalledWith('1', true);
    fireEvent.keyDown(row, { key: 'ArrowLeft' });
    expect(onExpandedChange).toHaveBeenCalledWith('1', false);
  });

  it('flashes the sorted column once the re-sorted rows arrive', () => {
    const sort: SortState = { columnId: 'ref', direction: 'desc' };
    const { rerender } = render(<DataTable {...base} />);
    rerender(<DataTable {...base} sort={sort} />);
    expect(screen.getByRole('cell', { name: 'ARC-0001' })).not.toHaveClass('ui-sort-flash-a');
    rerender(<DataTable {...base} sort={sort} rows={[...rows].reverse()} />);
    expect(screen.getByRole('cell', { name: 'ARC-0001' })).toHaveClass('ui-sort-flash-a');
    expect(screen.getByRole('cell', { name: 'Lobby finishes' })).not.toHaveClass('ui-sort-flash-a');
  });

  it('keeps the motion of section 14.4.6 and 14.4.8 in CSS', () => {
    expect(css).toMatch(/\.ui-row:hover > td\s*\{[^}]*transition-duration: var\(--motion-instant\)/);
    expect(css).toMatch(/\.ui-row > td\s*\{\s*transition: box-shadow var\(--dur-hover-out\)/);
    expect(css).toMatch(/\[data-scrolled='true'\] \.ui-thead\s*\{[^}]*var\(--head-shadow\)/);
    expect(css).toMatch(/--head-shadow: 0 8px 16px -12px/);
    expect(css).toMatch(/\.ui-expand\s*\{[^}]*grid-template-rows: 0fr/);
  });
});
