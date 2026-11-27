import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Aura } from './components/aura/aura';
import { Button } from './components/button/button';
import { Card } from './components/card/card';
import { Drawer } from './components/drawer/drawer';
import { Modal } from './components/modal/modal';
import { Sidebar } from './components/sidebar/sidebar';
import { SidebarItem, SidebarSection } from './components/sidebar/sidebar-item';
import { StatusKey } from './components/status-key/status-key';
import { Tabs } from './components/tabs/tabs';
import { DatePicker } from './components/date-picker/date-picker';
import { KpiTile } from './components/kpi-tile/kpi-tile';
import { PageHero } from './components/page-hero/page-hero';
import { SegmentedControl } from './components/segmented-control/segmented-control';
import { ChartLegend } from './charts/chart-legend';
import { Tooltip } from './components/tooltip/tooltip';
import { ChartContainer } from './charts/chart-container';

describe('glass materials on components (v2.1)', () => {
  it('Card is content glass (no blur class), 20 px radius, no extra border utility', () => {
    render(<Card title="A">x</Card>);
    const card = screen.getByRole('region', { name: 'A' });
    expect(card).toHaveClass('glass-card', 'rounded-card');
    expect(card.className).not.toMatch(/backdrop/);
  });

  it('ChartContainer sits on content glass', () => {
    const { container } = render(
      <ChartContainer title="T" description="d" table={{ columns: ['a'], rows: [] }} empty>
        x
      </ChartContainer>,
    );
    expect(container.querySelector('figure')).toHaveClass('glass-card');
  });

  it('Modal and Drawer are overlay glass; the navigation drawer is chrome glass', () => {
    const noop = () => undefined;
    const { rerender } = render(<Modal open onClose={noop} title="M" />);
    expect(screen.getByRole('dialog')).toHaveClass('glass-overlay', 'rounded-xl');
    rerender(<Drawer open onClose={noop} title="D" />);
    expect(screen.getByRole('dialog')).toHaveClass('glass-overlay', 'rounded-s-xl');
    rerender(<Drawer open onClose={noop} title="D" side="start" surface="dark" />);
    expect(screen.getByRole('dialog')).toHaveClass('glass-chrome', 'rounded-e-xl');
  });

  it('Tooltip and StatusKey are overlay glass', async () => {
    render(
      <>
        <Tooltip content="Tip" delay={0}>
          <button type="button">t</button>
        </Tooltip>
        <StatusKey items={[{ code: 'A', description: 'Approved' }]} />
      </>,
    );
    await userEvent.hover(screen.getByRole('button', { name: 't' }));
    expect(await screen.findByRole('tooltip')).toHaveClass('glass-tooltip');
    await userEvent.click(screen.getByRole('button', { name: 'Key' }));
    expect(document.querySelector('.glass-overlay')).not.toBeNull();
  });

  it('Button is a pill with a press scale; secondary is tinted with an edge', () => {
    render(
      <>
        <Button>P</Button>
        <Button variant="secondary">S</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'P' })).toHaveClass(
      'rounded-full',
      'ui-press',
    );
    expect(screen.getByRole('button', { name: 'S' })).toHaveClass('bg-field', 'border-field-edge');
  });

  it('Tabs are a pill-segment track with a white selected pill', () => {
    render(
      <Tabs
        label="L"
        defaultValue="a"
        items={[
          { id: 'a', label: 'A', panel: 'pa' },
          { id: 'b', label: 'B', panel: 'pb' },
        ]}
      />,
    );
    expect(screen.getByRole('tablist')).toHaveClass('rounded-full', 'bg-tint');
    expect(screen.getByRole('tab', { name: 'A' })).toHaveClass('bg-card');
    expect(screen.getByRole('tab', { name: 'B' })).not.toHaveClass('bg-card');
  });

  it('Aura is a decorative fixed layer', () => {
    const { container } = render(<Aura />);
    expect(container.firstElementChild).toHaveClass('ui-aura');
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('collapsed rail (D18)', () => {
  const rail = (collapsed: boolean) => (
    <Sidebar collapsed={collapsed} onCollapsedChange={() => undefined}>
      <SidebarSection label="Overview">
        <SidebarItem href="/d" icon="dashboard" label="Dashboard" current />
        <SidebarItem href="/p" icon="progress" label="Progress" />
      </SidebarSection>
    </Sidebar>
  );

  it('keeps every icon visible and clickable as a labelled link (rail row height, D56)', () => {
    render(rail(true));
    for (const name of ['Dashboard', 'Progress']) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('aria-label', name);
      expect(link).toHaveClass('min-h-[var(--nav-row,2.75rem)]');
      expect(link.querySelector('svg')).not.toBeNull();
    }
  });

  it('is an inset floating glass panel with the toggle in the header', () => {
    const { container } = render(rail(false));
    const panel = container.querySelector('[data-collapsed]');
    expect(panel).toHaveClass('glass-chrome-frame', 'rounded-2xl', 'm-3');
    expect(container.querySelector('.ui-rail-bg')).toHaveClass('glass-chrome-fill');
    expect(screen.getByRole('button', { name: 'Collapse navigation' })).toHaveClass(
      'size-9',
      'rounded-full',
    );
  });

  it('opens a glass tooltip with the name on focus', async () => {
    render(rail(true));
    screen.getByRole('link', { name: 'Progress' }).focus();
    expect(await screen.findByRole('tooltip')).toHaveClass('glass-tooltip');
  });
});

describe('v2.1 visual fixes', () => {
  it('D1: KPI chips wrap to their own line instead of clipping', () => {
    render(
      <KpiTile
        variant="hero"
        label="Approved"
        rate={0.563}
        codes={[{ code: 'A' }, { code: 'B' }]}
        valueTestId="v"
      />,
    );
    const row = screen.getByTestId('v').parentElement;
    expect(row).toHaveClass('flex-wrap');
    expect(screen.getByRole('img', { name: 'B' }).parentElement).toHaveClass('flex-wrap');
  });

  it('D3: the hero circles fade out with a mask and stay at 10 % or less', () => {
    const { container } = render(<PageHero title="T">tiles</PageHero>);
    const fade = container.querySelector<HTMLElement>('div[aria-hidden][style]');
    expect(
      fade?.style.maskImage || fade?.style.webkitMaskImage || fade?.getAttribute('style'),
    ).toMatch(/linear-gradient/);
    expect(container.querySelector('svg')).toHaveClass('opacity-10');
  });

  it('D4: the segmented track has a fill and a 1 px edge, the thumb a highlight', () => {
    const { container } = render(
      <SegmentedControl label="Log" options={[{ value: 'a', label: 'A' }]} />,
    );
    expect(screen.getByRole('radiogroup')).toHaveClass('bg-field', 'border', 'border-field-edge');
    expect(container.querySelector('span[aria-hidden]')).toHaveClass('ui-segment-thumb');
  });

  it('D5: the date field never clips dd/mm/yyyy', () => {
    const { container } = render(<DatePicker label="From" />);
    expect(container.querySelector('input')?.parentElement?.parentElement).toHaveClass('min-w-44', 'shrink-0');
  });

  it('D6: a line series gets a solid line with a dot, not the dashed target swatch', () => {
    const { container } = render(
      <ChartLegend items={[{ label: 'Cumulative approval', color: 'shopDrawings', line: true }]} />,
    );
    expect(container.querySelector('.border-dashed')).toBeNull();
    expect(container.querySelector('.rounded-full')).not.toBeNull();
  });
});
