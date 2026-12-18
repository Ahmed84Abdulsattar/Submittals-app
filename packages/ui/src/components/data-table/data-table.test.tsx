import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { sampleRows, type SampleSubmittal } from '../../stories/fixtures';
import { DataTable } from './data-table';
import type { Column } from './types';

const columns: Column<SampleSubmittal>[] = [
  { id: 'reference', header: 'Reference', sortable: true, cell: (r) => r.reference },
  { id: 'title', header: 'Title', cell: (r) => r.title },
];

const rows = sampleRows.slice(0, 3);
const base = { caption: 'Register', columns, rows, getRowId: (r: SampleSubmittal) => r.id };

describe('DataTable', () => {
  it('renders a captioned table with column headers and rows', () => {
    render(<DataTable {...base} />);
    expect(screen.getByRole('table', { name: 'Register' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    expect(screen.getAllByRole('row')).toHaveLength(4);
  });

  it('cycles sort ascending, descending, none and exposes aria-sort', async () => {
    const onSortChange = vi.fn();
    const { rerender } = render(<DataTable {...base} onSortChange={onSortChange} />);
    const header = screen.getByRole('columnheader', { name: /Reference/ });
    expect(header).toHaveAttribute('aria-sort', 'none');
    await userEvent.click(within(header).getByRole('button'));
    expect(onSortChange).toHaveBeenLastCalledWith({ columnId: 'reference', direction: 'asc' });
    rerender(
      <DataTable
        {...base}
        onSortChange={onSortChange}
        sort={{ columnId: 'reference', direction: 'asc' }}
      />,
    );
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(within(header).getByRole('button'));
    expect(onSortChange).toHaveBeenLastCalledWith({ columnId: 'reference', direction: 'desc' });
    rerender(
      <DataTable
        {...base}
        onSortChange={onSortChange}
        sort={{ columnId: 'reference', direction: 'desc' }}
      />,
    );
    await userEvent.click(within(header).getByRole('button'));
    expect(onSortChange).toHaveBeenLastCalledWith(null);
  });

  it('goes to the last page when the page asked for is past the end, once', () => {
    const onPageChange = vi.fn();
    const pagination = { page: 9, pageSize: 25, total: 60, onPageChange };
    const { rerender } = render(<DataTable {...base} rows={[]} pagination={pagination} />);
    expect(onPageChange.mock.calls).toEqual([[3]]);
    expect(screen.queryByText('No results')).toBeNull();
    rerender(<DataTable {...base} rows={[]} pagination={{ ...pagination, onPageChange: (page) => onPageChange(page) }} />);
    expect(onPageChange).toHaveBeenCalledTimes(1);
    // Rows of the answer before are still on screen, or there is nothing at all: no page is gone.
    rerender(<DataTable {...base} pagination={{ ...pagination, page: 8 }} />);
    rerender(<DataTable {...base} rows={[]} pagination={{ ...pagination, total: 0 }} />);
    expect(onPageChange).toHaveBeenCalledTimes(1);
    expect(screen.getByText('No results')).toBeInTheDocument();
  });

  it('activates a row with click, Enter and Space', async () => {
    const onRowClick = vi.fn();
    render(<DataTable {...base} onRowClick={onRowClick} />);
    const row = screen.getByRole('row', { name: /I128-SD-002/ });
    await userEvent.click(row);
    row.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onRowClick).toHaveBeenCalledTimes(3);
    expect(onRowClick).toHaveBeenCalledWith(rows[1]);
  });

  it('marks the selected row', () => {
    render(<DataTable {...base} selectedRowId="row-2" onRowClick={() => undefined} />);
    expect(screen.getByRole('row', { name: /I128-SD-002/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('paginates and reports the range', async () => {
    const onPageChange = vi.fn();
    render(<DataTable {...base} pagination={{ page: 2, pageSize: 3, total: 10, onPageChange }} />);
    expect(screen.getByText('Showing 4 to 6 of 10')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenLastCalledWith(3);
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(onPageChange).toHaveBeenLastCalledWith(1);
  });

  it('disables Previous on the first page and Next on the last', () => {
    render(
      <DataTable
        {...base}
        pagination={{ page: 1, pageSize: 3, total: 6, onPageChange: () => undefined }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('hides the pagination bar when everything fits on one page', () => {
    render(
      <DataTable
        {...base}
        pagination={{ page: 1, pageSize: 3, total: 3, onPageChange: () => undefined }}
      />,
    );
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();
  });

  it('shows placeholders while loading and the empty state without rows', () => {
    const { rerender } = render(<DataTable {...base} loading />);
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    rerender(<DataTable {...base} rows={[]} />);
    expect(screen.getByText('No results')).toBeInTheDocument();
  });

  it('renders the filter slot above the table and keeps clicks inside cells from activating the row', async () => {
    const onRowClick = vi.fn();
    const cols: Column<SampleSubmittal>[] = [
      { id: 'a', header: 'A', cell: () => <button type="button">Inner</button> },
    ];
    render(
      <DataTable {...base} columns={cols} onRowClick={onRowClick} toolbar={<span>Filters</span>} />,
    );
    expect(screen.getByText('Filters')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Inner' })[0] as HTMLElement);
    expect(onRowClick).not.toHaveBeenCalled();
  });
});

describe('DataTable layout', () => {
  const region = () => screen.getByRole('region', { name: 'Register (scrollable)' });

  it('keeps cells and headers on one line unless a column opts in to wrap', () => {
    const cols: Column<SampleSubmittal>[] = [
      { id: 'reference', header: 'Reference', cell: (r) => r.reference },
      { id: 'title', header: 'Title', wrap: true, cell: (r) => r.title },
    ];
    render(<DataTable {...base} columns={cols} />);
    expect(screen.getByRole('columnheader', { name: 'Title' })).toHaveClass('whitespace-nowrap');
    const cells = within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('cell');
    expect(cells[0]).toHaveClass('whitespace-nowrap');
    expect(cells[1]).toHaveClass('whitespace-normal');
    expect(cells[1]).not.toHaveClass('whitespace-nowrap');
  });

  it('does not cap the scroll area height by default', () => {
    render(<DataTable {...base} />);
    expect(region().style.maxHeight).toBe('');
  });

  it('fillViewport caps the scroll area so it ends inside the window, leaving room for pagination', () => {
    vi.stubGlobal('innerHeight', 900);
    const { rerender } = render(<DataTable {...base} fillViewport />);
    const withoutPaging = Number.parseInt(region().style.maxHeight, 10);
    expect(withoutPaging).toBeGreaterThan(320);
    expect(withoutPaging).toBeLessThan(900);
    rerender(
      <DataTable
        {...base}
        fillViewport
        pagination={{ page: 1, pageSize: 3, total: 9, onPageChange: () => undefined }}
      />,
    );
    expect(Number.parseInt(region().style.maxHeight, 10)).toBeLessThan(withoutPaging);
    vi.unstubAllGlobals();
  });

  it('fillViewport never shrinks the scroll area below a usable minimum on short windows', () => {
    vi.stubGlobal('innerHeight', 200);
    render(<DataTable {...base} fillViewport />);
    expect(region().style.maxHeight).toBe('320px');
    vi.unstubAllGlobals();
  });
});

const pagination = { page: 1, pageSize: 2, total: 3, onPageChange: () => undefined };

describe('DataTable showSummary', () => {
  it('shows "Showing 1 to 3 of 3" by default and hides it on request, keeping the page controls', () => {
    const { rerender } = render(<DataTable {...base} pagination={pagination} />);
    expect(screen.getByText('Showing 1 to 2 of 3')).toBeInTheDocument();
    rerender(<DataTable {...base} pagination={pagination} showSummary={false} />);
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument();
  });
});

describe('DataTable scroll="page"', () => {
  it('has no inner scroll region and no vertical overflow wrapper (the page scrolls)', () => {
    const { container } = render(<DataTable {...base} scroll="page" />);
    expect(screen.queryByRole('region')).toBeNull();
    expect(container.querySelector('.overflow-auto')).toBeNull();
    expect(container.querySelector('.overflow-x-clip')).not.toBeNull();
  });

  it('keeps the header sticky to the viewport, below the offset', () => {
    render(<DataTable {...base} scroll="page" stickyOffset="4rem" />);
    const header = screen.getByRole('columnheader', { name: /Reference/ });
    expect(header).toHaveClass('sticky');
    expect(header.style.top).toBe('var(--ui-sticky-top)');
    expect(
      header.closest<HTMLElement>('[data-wide]')?.style.getPropertyValue('--ui-sticky-top'),
    ).toBe('4rem');
  });

  it('defaults the sticky offset to the viewport top', () => {
    render(<DataTable {...base} scroll="page" />);
    expect(
      screen
        .getByRole('columnheader', { name: /Title/ })
        .closest<HTMLElement>('[data-wide]')
        ?.style.getPropertyValue('--ui-sticky-top'),
    ).toBe('0px');
  });

  it('the default region mode is unchanged', () => {
    render(<DataTable {...base} />);
    expect(screen.getByRole('region', { name: 'Register (scrollable)' })).toBeInTheDocument();
  });
});

describe('DataTable scroll=page, table wider than its card', () => {
  it('ignores stickyOffset in the sideways-scroll fallback so the header cannot cover row 1', () => {
    const scrollWidth = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    render(<DataTable {...base} scroll="page" stickyOffset="4rem" />);
    const wrapper = screen.getByRole('region', { name: 'Register (scrollable)' });
    expect(wrapper).toHaveAttribute('data-wide', 'true');
    expect(wrapper.style.getPropertyValue('--ui-sticky-top')).toBe('0px');
    scrollWidth.mockRestore();
    clientWidth.mockRestore();
  });
});
