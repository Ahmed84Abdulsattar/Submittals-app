import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Canvas } from './components/canvas/canvas';
import { RingsMark } from './components/canvas/rings-mark';
import { FilterPanel } from './components/filters/filter-panel';
import { FilterChips } from './components/filters/filter-parts';
import { PageHeader } from './components/page-header/page-header';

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

  it('paints the canvas once, hidden from assistive tech, with only its one light (no watermark or grain)', () => {
    const { container } = render(<Canvas />);
    const root = container.firstElementChild;
    expect(root).toHaveClass('ui-canvas');
    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.ui-canvas__mesh')).not.toBeNull();
    for (const layer of ['light', 'rings', 'grain']) expect(container.querySelector(`.ui-canvas__${layer}`)).toBeNull();
  });

  it('draws nine still, non-scaling rings (no pulse class or keyframes anywhere)', () => {
    const { container } = render(<RingsMark />);
    expect(container.querySelectorAll('circle')).toHaveLength(9);
    expect(container.querySelector('svg')).toHaveClass('ui-icon');
    expect(container.querySelector('[class*="ring-pulse"]')).toBeNull();
    expect(readFileSync(resolve(__dirname, 'tokens-motion.css'), 'utf8')).not.toMatch(/ui-ring-pulse/);
  });
});
