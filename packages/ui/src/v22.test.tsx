import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './components/button/button';
import { IconButton } from './components/button/icon-button';
import { TextLink } from './components/button/text-link';
import { Card } from './components/card/card';
import { DataTable } from './components/data-table/data-table';
import { Disclosure } from './components/disclosure/disclosure';
import { Skeleton } from './components/feedback/spinner';
import { KpiTile } from './components/kpi-tile/kpi-tile';
import { Sidebar } from './components/sidebar/sidebar';
import { SidebarItem, SidebarSection } from './components/sidebar/sidebar-item';
import { ChartContainer } from './charts/chart-container';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('button hierarchy (no bare text)', () => {
  it('secondary has a tinted fill and an edge; tertiary gets a chevron; ghost keeps its own icon only', () => {
    render(
      <>
        <Button variant="secondary">Sec</Button>
        <Button variant="tertiary">Ter</Button>
        <Button variant="ghost">Gho</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Sec' })).toHaveClass('bg-field', 'border-field-edge');
    expect(screen.getByRole('button', { name: 'Ter' }).querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Gho' }).querySelector('svg')).toBeNull();
    expect(screen.getByRole('button', { name: 'Gho' })).toHaveClass('bg-tint');
  });

  it('disabled is 40 % with no edge and not-allowed, and does not fire', async () => {
    const onClick = vi.fn();
    render(
      <Button variant="secondary" disabled onClick={onClick}>
        Off
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Off' });
    expect(button).toHaveClass(
      'disabled:opacity-(--opacity-disabled)',
      'disabled:border-transparent',
      'disabled:cursor-not-allowed',
    );
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('IconButton is a 36 px circle with a 44 px hit area and a tooltip', async () => {
    render(<IconButton icon="filter" label="Filter" />);
    const button = screen.getByRole('button', { name: 'Filter' });
    expect(button).toHaveClass('size-9', 'rounded-full', 'before:-inset-1');
    await userEvent.hover(button);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Filter');
  });

  it('IconButton shows pressed as the selected pill', () => {
    render(<IconButton icon="filter" label="Filter" pressed />);
    expect(screen.getByRole('button', { name: 'Filter' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Filter' })).toHaveClass('bg-aqua/16');
  });

  it('inline links are underlined at rest and thicken on hover', () => {
    render(<TextLink inline href="/x">Go</TextLink>);
    expect(screen.getByRole('link', { name: 'Go' })).toHaveClass('underline', 'hover:decoration-2');
  });

  it('Disclosure rotates its chevron and wires aria-expanded', async () => {
    render(<Disclosure title="Manual upload">body</Disclosure>);
    const button = screen.getByRole('button', { name: 'Manual upload' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button.querySelector('svg')).not.toHaveClass('rotate-90');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button.querySelector('svg')).toHaveClass('rotate-90');
    expect(screen.getByText('body')).toBeVisible();
  });
});

describe('Skeleton', () => {
  it('delays with CSS only (no state, no timer) and sweeps a band', () => {
    const { container } = render(<Skeleton className="h-4 w-20" />);
    const block = container.firstElementChild as HTMLElement;
    expect(block).toHaveClass('ui-skeleton');
    expect(block.style.getPropertyValue('--ui-skeleton-delay')).toBe('200ms');
  });

  it('a table skeleton renders at most 10 rows however large the page size', () => {
    const columns = [{ id: 'n', header: 'N', cell: (r: { n: string }) => r.n }];
    render(
      <DataTable
        caption="T"
        columns={columns}
        rows={[]}
        getRowId={(r) => r.n}
        loading
        pagination={{ page: 1, pageSize: 50, total: 0, onPageChange: () => undefined }}
      />,
    );
    expect(screen.getAllByRole('row')).toHaveLength(11);
  });
});

describe('DataTable affordances', () => {
  const rows = [{ id: '1', name: 'Alpha' }];
  const columns = [
    { id: 'name', header: 'Name', sortable: true, cell: (r: { name: string }) => r.name },
  ];

  it('shows both sort arrows always, the active direction at full strength, with aria-sort', () => {
    const { rerender } = render(
      <DataTable caption="T" columns={columns} rows={rows} getRowId={(r) => r.id} />,
    );
    const header = screen.getByRole('columnheader', { name: /Name/ });
    expect(header).toHaveAttribute('aria-sort', 'none');
    expect(header.querySelectorAll('svg path')).toHaveLength(2);
    expect(
      [...header.querySelectorAll('path')].every((p) => p.getAttribute('opacity') === '0.35'),
    ).toBe(true);
    rerender(
      <DataTable
        caption="T"
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        sort={{ columnId: 'name', direction: 'asc' }}
      />,
    );
    const paths = [...screen.getByRole('columnheader', { name: /Name/ }).querySelectorAll('path')];
    expect(paths.map((p) => p.getAttribute('opacity'))).toEqual(['1', '0.35']);
  });

  it('adds a chevron column when rows are clickable, 40 % at rest', async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        caption="T"
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        onRowClick={onRowClick}
      />,
    );
    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    const row = screen.getByRole('row', { name: /Alpha/ });
    const chevron = row.querySelector('td[aria-hidden] svg');
    expect(chevron).toHaveClass('opacity-40', 'group-hover:opacity-100');
    await userEvent.click(row);
    expect(onRowClick).toHaveBeenCalled();
  });

  it('has no chevron column without onRowClick', () => {
    render(<DataTable caption="T" columns={columns} rows={rows} getRowId={(r) => r.id} />);
    expect(screen.getAllByRole('columnheader')).toHaveLength(1);
  });
});

describe('ChartContainer Chart | Table toggle', () => {
  it('shows both states at once and marks the active one', async () => {
    render(
      <ChartContainer title="T" description="d" table={{ columns: ['a'], rows: [['x']] }}>
        plot
      </ChartContainer>,
    );
    const group = screen.getByRole('group', { name: 'View' });
    expect(within(group).getByRole('button', { name: 'Show as chart' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(group).getByRole('button', { name: 'Show as table' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await userEvent.click(within(group).getByRole('button', { name: 'Show as table' }));
    expect(within(group).getByRole('button', { name: 'Show as table' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('table', { name: 'T' })).toBeInTheDocument();
  });
});

describe('clickable cards and tiles', () => {
  it('every Card has the glare; an interactive Card is a link with an arrow, lift and press', () => {
    const { rerender } = render(<Card title="Plain">x</Card>);
    expect(screen.getByRole('region', { name: 'Plain' })).toHaveClass('ui-glare');
    rerender(
      <Card title="Open" interactive href="/lesson">
        x
      </Card>,
    );
    const link = screen.getByRole('link', { name: /Open/ });
    expect(link).toHaveClass('ui-clickable', 'ui-glare', 'cursor-pointer');
    expect(link.querySelector('svg')).not.toBeNull();
  });

  it('an interactive Card with onClick is a button', async () => {
    const onClick = vi.fn();
    render(
      <Card title="Go" interactive onClick={onClick}>
        x
      </Card>,
    );
    await userEvent.click(screen.getByRole('button', { name: /Go/ }));
    expect(onClick).toHaveBeenCalled();
  });

  it('KpiTile href renders a link with the corner arrow', () => {
    render(<KpiTile label="Approved" value="1" href="/register?status=A" />);
    const link = screen.getByRole('link', { name: /Approved/ });
    expect(link).toHaveAttribute('href', '/register?status=A');
    expect(link.querySelector('svg')).not.toBeNull();
    expect(link).toHaveClass('active:scale-98');
  });
});

describe('Sidebar active pill', () => {
  it('is one element that follows the current item', () => {
    const rail = (current: string) => (
      <Sidebar collapsed={false} onCollapsedChange={() => undefined}>
        <SidebarSection label="Nav">
          <SidebarItem href="/a" icon="dashboard" label="A" current={current === 'a'} />
          <SidebarItem href="/b" icon="progress" label="B" current={current === 'b'} />
        </SidebarSection>
      </Sidebar>
    );
    const { rerender } = render(rail('a'));
    expect(screen.getAllByTestId('active-pill')).toHaveLength(1);
    rerender(rail('b'));
    expect(screen.getAllByTestId('active-pill')).toHaveLength(1);
    expect(screen.getByTestId('active-pill').style.transform).toMatch(/translateY\(/);
  });
});
