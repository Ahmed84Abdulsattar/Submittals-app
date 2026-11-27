import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { sampleRows, type SampleSubmittal } from '../../stories/fixtures';
import { Badge } from '../badge/badge';
import { Input } from '../input/input';
import { Select } from '../select/select';
import { DataTable } from './data-table';
import type { Column, DataTableProps, SortState } from './types';

const columns: Column<SampleSubmittal>[] = [
  {
    id: 'reference',
    header: 'Reference',
    sortable: true,
    cell: (r) => <span className="font-medium">{r.reference}</span>,
    className: 'min-w-40',
  },
  { id: 'title', header: 'Title', cell: (r) => r.title, className: 'min-w-56' },
  { id: 'discipline', header: 'Discipline', sortable: true, cell: (r) => r.discipline },
  {
    id: 'status',
    header: 'Status',
    sortable: true,
    cell: (r) => <Badge status={r.status} display="code" />,
  },
  { id: 'submitted', header: 'Submitted', sortable: true, align: 'end', cell: (r) => r.submitted },
];

const base: DataTableProps<SampleSubmittal> = {
  caption: 'Submittal register',
  columns,
  rows: sampleRows,
  getRowId: (r) => r.id,
};

const meta = {
  title: 'Components/DataTable',
  component: DataTable<SampleSubmittal>,
  args: base,
} satisfies Meta<typeof DataTable<SampleSubmittal>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { args: { loading: true } };
export const Empty: Story = { args: { rows: [] } };

function InteractiveExample() {
  const [sort, setSort] = useState<SortState | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const rows = sampleRows.filter((r) => r.title.toLowerCase().includes(query.toLowerCase()));
    if (!sort) return rows;
    const key = sort.columnId as keyof SampleSubmittal;
    const dir = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => String(a[key]).localeCompare(String(b[key])) * dir);
  }, [query, sort]);

  return (
    <DataTable
      {...base}
      rows={filtered.slice((page - 1) * pageSize, page * pageSize)}
      sort={sort}
      onSortChange={setSort}
      selectedRowId={selected}
      onRowClick={(r) => setSelected(r.id)}
      pagination={{
        page,
        pageSize,
        total: filtered.length,
        onPageChange: setPage,
        onPageSizeChange: setPageSize,
        pageSizeOptions: [5, 10],
      }}
      toolbar={
        <>
          <Input
            label="Search"
            hideLabel
            type="search"
            icon="search"
            placeholder="Search title"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            wrapperClassName="w-64"
          />
          <Select
            label="Discipline"
            hideLabel
            placeholder="All disciplines"
            options={[{ value: 'ARC', label: 'Architecture' }]}
          />
        </>
      }
    />
  );
}

/** Sort (click headers), filter slot, pagination and row selection (click or Enter / Space on a row). */
export const Interactive: Story = { render: () => <InteractiveExample /> };

/** Sticky header inside a height-limited scroll area. Resize to 360px to see sideways scrolling. */
export const StickyHeader: Story = {
  args: {
    rows: [...sampleRows, ...sampleRows].map((r, i) => ({ ...r, id: `${r.id}-${i}` })),
    maxHeightClass: 'max-h-80',
  },
};

const wideColumns: Column<SampleSubmittal>[] = [
  ...columns
    .slice(0, 2)
    .map((c) => (c.id === 'title' ? { ...c, wrap: true, className: 'max-w-80' } : c)),
  ...['Building', 'Contractor', 'Consultant', 'Subcontractor', 'Revision', 'Reviewed', 'Due'].map(
    (header): Column<SampleSubmittal> => ({
      id: header.toLowerCase(),
      header,
      cell: (r) => `${header} ${r.reference}`,
      className: 'min-w-48',
    }),
  ),
  columns[3] as Column<SampleSubmittal>,
];

/**
 * Wide table with `fillViewport`: the table ends inside the window, so the horizontal scrollbar is
 * on screen and scrolling stays inside the table. The title wraps; every other cell is one line.
 */
export const FillViewportWide: Story = {
  parameters: { layout: 'fullscreen' },
  args: {
    columns: wideColumns,
    rows: [...sampleRows, ...sampleRows, ...sampleRows].map((r, i) => ({
      ...r,
      id: `${r.id}-${i}`,
    })),
    fillViewport: true,
  },
};

/** scroll="page": no inner scroll area; the table scrolls with the page and the header sticks to the viewport (offset for a sticky filter bar). */
export const PageScroll: Story = {
  args: {
    scroll: 'page',
    stickyOffset: '0px',
    showSummary: false,
    rows: [...sampleRows, ...sampleRows.map((r) => ({ ...r, id: r.id + 'b' }))],
    pagination: { page: 1, pageSize: 25, total: 24, onPageChange: () => undefined },
  },
};
