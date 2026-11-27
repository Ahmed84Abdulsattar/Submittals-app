import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Card } from './components/card/card';
import { CheckboxGroup } from './components/checkbox-group/checkbox-group';
import { DataTable } from './components/data-table/data-table';
import { KpiTile } from './components/kpi-tile/kpi-tile';
import { Sidebar } from './components/sidebar/sidebar';
import { SidebarItem, SidebarSection } from './components/sidebar/sidebar-item';
import { Tabs } from './components/tabs/tabs';

describe('v2.2 follow-ups', () => {
  it('a clickable KpiTile never nests an interactive element and describes its chips', () => {
    render(
      <KpiTile
        label="Approved"
        rate={0.5}
        onClick={() => undefined}
        codes={[
          { code: 'A', description: 'Approved' },
          { code: 'B', description: 'Approved as noted' },
        ]}
      />,
    );
    const tile = screen.getByRole('button', { name: /Approved/ });
    expect(tile.querySelectorAll('button, a')).toHaveLength(0);
    const described = tile.getAttribute('aria-describedby');
    expect(document.getElementById(described ?? '')).toHaveTextContent(
      'A: Approved, B: Approved as noted',
    );
  });

  it('an interactive Card takes an accessible label instead of its whole text', () => {
    render(
      <Card title="Long title" interactive href="/l" label="Open lesson Long title">
        lots of body text
      </Card>,
    );
    expect(screen.getByRole('link', { name: 'Open lesson Long title' })).toBeInTheDocument();
  });

  it('rowChevron={false} opts out of the chevron column', () => {
    const columns = [{ id: 'n', header: 'N', cell: (r: { n: string }) => r.n }];
    render(
      <DataTable
        caption="T"
        columns={columns}
        rows={[{ n: 'a' }]}
        getRowId={(r) => r.n}
        onRowClick={() => undefined}
        rowChevron={false}
      />,
    );
    expect(screen.getAllByRole('columnheader')).toHaveLength(1);
  });

  it('the chevron column header is visually hidden text, never an empty cell', () => {
    const columns = [{ id: 'n', header: 'N', cell: (r: { n: string }) => r.n }];
    render(
      <DataTable
        caption="T"
        columns={columns}
        rows={[{ n: 'a' }]}
        getRowId={(r) => r.n}
        onRowClick={() => undefined}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Open' })).toBeInTheDocument();
  });

  it('tabs have hover and focus states and checkbox options are 14 px', () => {
    render(
      <>
        <Tabs
          label="L"
          defaultValue="a"
          items={[
            { id: 'a', label: 'A', panel: 'x' },
            { id: 'b', label: 'B', panel: 'y' },
          ]}
        />
        <CheckboxGroup
          legend="Users"
          options={[{ value: 'u', label: 'User one' }]}
          value={[]}
          onChange={() => undefined}
        />
      </>,
    );
    expect(screen.getByRole('tab', { name: 'B' })).toHaveClass('hover:bg-tint-hover', 'ui-focus');
    expect(screen.getByText('User one').closest('label')).toHaveClass('text-sm');
  });

  it('the sidebar header toggle is a visible 36 px circle whose tooltip is always on', async () => {
    render(
      <Sidebar collapsed={false} onCollapsedChange={() => undefined}>
        <SidebarSection label="N">
          <SidebarItem href="/a" icon="dashboard" label="A" />
        </SidebarSection>
      </Sidebar>,
    );
    const toggle = screen.getByRole('button', { name: 'Collapse navigation' });
    expect(toggle).toHaveClass('size-9', 'rounded-full', 'bg-white/8', 'before:-inset-1');
    await userEvent.hover(toggle);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Collapse navigation');
  });
});
