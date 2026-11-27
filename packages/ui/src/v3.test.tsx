import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Canvas } from './components/canvas/canvas';
import { RingsMark } from './components/canvas/rings-mark';
import { FilterPanel } from './components/filters/filter-panel';
import { FilterChips } from './components/filters/filter-parts';
import { KpiHero } from './components/kpi-tile/kpi-hero';
import { PageHeader } from './components/page-header/page-header';

const columns = [
  { label: 'Total', value: '126', split: [{ label: 'SD', value: 62 }, { label: 'MS', value: 64 }] },
  {
    label: 'Approved',
    rate: 0.563,
    count: 71,
    base: 126,
    meter: 'A' as const,
    codes: [
      { code: 'A', description: 'Approved' },
      { code: 'B', description: 'Approved as noted' },
    ],
  },
];

describe('KpiHero', () => {
  it('is one flat band with one column per tile, the chips inline, and a single caption under it', () => {
    const { container } = render(
      <KpiHero columns={columns} caption="Excel saved 19 Oct 2026, 09:00" />,
    );
    expect(container.querySelector('.ui-kpi-hero')).toHaveStyle({ '--kpi-cols': '2' });
    expect(container.querySelectorAll('.ui-kpi-col')).toHaveLength(2);
    expect(screen.getByRole('img', { name: 'A, Approved' })).toBeInTheDocument();
    expect(screen.getByText('SD 62 · MS 64')).toBeInTheDocument();
    expect(screen.getByText('71 of 126')).toBeInTheDocument();
    expect(screen.getByText('Excel saved 19 Oct 2026, 09:00')).toBeInTheDocument();
    expect(container.querySelectorAll('.ui-kpi-meter')).toHaveLength(1);
  });

  it('makes a clickable column a real button and a linked one an anchor', async () => {
    const onClick = vi.fn();
    render(
      <KpiHero
        columns={[
          { label: 'Approved', rate: 0.5, onClick, testId: 'kpi-approved' },
          { label: 'Overdue', rate: 0.2, href: '/register' },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /Approved/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('kpi-approved')).toBe(screen.getByRole('button', { name: /Approved/ }));
    expect(screen.getByRole('link', { name: /Overdue/ })).toHaveAttribute('href', '/register');
  });
});

describe('FilterPanel', () => {
  it('is inert and hidden when closed, and open with no stray tab stops when opened', () => {
    const { rerender } = render(
      <FilterPanel id="p" open={false}>
        <input aria-label="Discipline" />
      </FilterPanel>,
    );
    const panel = document.getElementById('p');
    expect(panel).toHaveAttribute('inert');
    expect(panel).toHaveAttribute('data-open', 'false');
    expect(screen.getByLabelText('Discipline')).not.toBeVisible();
    rerender(
      <FilterPanel id="p" open>
        <input aria-label="Discipline" />
      </FilterPanel>,
    );
    expect(panel).not.toHaveAttribute('inert');
    expect(screen.getByLabelText('Discipline')).toBeVisible();
  });

  it('shows Clear all and Apply only when changes are pending', async () => {
    const onApply = vi.fn();
    const { rerender } = render(
      <FilterPanel id="p" open onApply={onApply}>
        <span>x</span>
      </FilterPanel>,
    );
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    rerender(
      <FilterPanel id="p" open showFooter onApply={onApply}>
        <span>x</span>
      </FilterPanel>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalled();
  });
});

describe('FilterChips motion', () => {
  it('removes a chip at once when animation is off (reduced motion, tests)', () => {
    const chip = { id: 'a', label: 'Discipline', value: 'ARC' };
    const { rerender } = render(<FilterChips chips={[chip]} onRemove={() => undefined} onClearAll={() => undefined} />);
    expect(screen.getByText('ARC')).toBeInTheDocument();
    rerender(<FilterChips chips={[]} onRemove={() => undefined} onClearAll={() => undefined} />);
    expect(screen.queryByText('ARC')).toBeNull();
  });
});

describe('PageHeader, Canvas and RingsMark', () => {
  it('renders the one h1 with theme text colours and the actions at the end', () => {
    render(<PageHeader title="Register" subtitle="Palm Court" actions={<button type="button">Export</button>} />);
    const h1 = screen.getByRole('heading', { level: 1, name: 'Register' });
    expect(h1).toHaveClass('text-fg', 'text-page');
    expect(screen.getByText('Palm Court')).toHaveClass('text-fg-muted');
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
  });

  it('paints the canvas once, hidden from assistive tech, with its layers', () => {
    const { container } = render(<Canvas />);
    const root = container.firstElementChild;
    expect(root).toHaveClass('ui-canvas');
    expect(root).toHaveAttribute('aria-hidden', 'true');
    for (const layer of ['mesh', 'light', 'rings', 'grain'])
      expect(container.querySelector(`.ui-canvas__${layer}`)).not.toBeNull();
  });

  it('draws nine non-scaling rings, and pulses them only when asked', () => {
    const { container, rerender } = render(<RingsMark />);
    expect(container.querySelectorAll('circle')).toHaveLength(9);
    expect(container.querySelector('svg')).toHaveClass('ui-icon');
    expect(container.querySelector('.ui-ring-pulse')).toBeNull();
    rerender(<RingsMark pulse />);
    expect(container.querySelectorAll('.ui-ring-pulse')).toHaveLength(9);
  });
});
