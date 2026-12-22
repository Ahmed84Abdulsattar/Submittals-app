import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EmptyState } from './components/empty-state/empty-state';
import { ChartSkeleton } from './components/feedback/skeleton-layouts';
import { LifecycleTrack } from './components/lifecycle-track/lifecycle-track';
import { TitleBlock } from './components/title-block/title-block';

const css = readFileSync(resolve(__dirname, 'craft.css'), 'utf8');

describe('TitleBlock', () => {
  it('is a header with the H1, the code tag and label / value cells', () => {
    render(
      <TitleBlock
        overline="Project"
        code="i128"
        title="Tower Residences"
        cells={[
          { label: 'Review days', value: 'Rev 0 14 · Resub 7' },
          { label: 'Rejection target', value: '10%' },
        ]}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Tower Residences' })).toHaveAttribute('data-shared', 'project-name');
    expect(screen.getByText('i128')).toHaveAttribute('data-shared', 'project-code');
    expect(screen.getByText('Review days').tagName).toBe('DT');
    expect(screen.getByText('Rev 0 14 · Resub 7').tagName).toBe('DD');
  });
  it('shows a leading element (a project thumbnail) before the title lines', () => {
    render(<TitleBlock title="Tower Residences" code="i128" leading={<img alt="Tower Residences" src="t.jpg" />} cells={[]} />);
    const slot = screen.getByTestId('title-block-leading');
    expect(slot).toContainElement(screen.getByRole('img', { name: 'Tower Residences' }));
    expect(slot.nextElementSibling).toContainElement(screen.getByRole('heading', { level: 1 }));
  });
  it('gives the cells their own ruled row that wraps (never squeezed next to the title)', () => {
    expect(css).toMatch(/\.ui-title-block\s*\{[^}]*grid-template-areas:\s*'lead actions'\s*'cells cells'/);
    expect(css).toMatch(/\.ui-tb-cells\s*\{[^}]*grid-template-columns: repeat\(auto-fit, minmax\(9\.5rem, 1fr\)\)/);
  });
});

describe('LifecycleTrack', () => {
  const nodes = [
    { id: 'up', label: 'Uploaded' },
    { id: 'read', label: 'Read' },
    { id: 'use', label: 'In use' },
    { id: 'undone', label: 'Undone' },
  ];
  it('lights the current node and fills the line up to it; the light travels on change', () => {
    const { rerender } = render(<LifecycleTrack label="Life" nodes={nodes} current="use" />);
    expect(screen.getByText('In use').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(document.querySelector('.ui-track')).toHaveStyle({ '--track-progress': String(2 / 3) });
    rerender(<LifecycleTrack label="Life" nodes={nodes} current="undone" />);
    expect(document.querySelector('.ui-track')).toHaveStyle({ '--track-progress': '1' });
    expect(css).toMatch(/\.ui-track-fill\s*\{[^}]*transition: scale 420ms var\(--ease-move\)/s);
  });
  it('keeps the labels for assistive tech in the compact form', () => {
    render(<LifecycleTrack compact label="Life" nodes={nodes} current="read" />);
    expect(screen.getByText('Read')).toHaveClass('sr-only');
  });
});

describe('EmptyState', () => {
  it('is start-aligned with one sentence and at most a primary and a secondary action', () => {
    render(
      <EmptyState
        title="No submittals match these filters"
        action={<button type="button">Clear filters</button>}
        secondaryAction={<button type="button">Show all 24</button>}
      />,
    );
    const heading = screen.getByRole('heading', { name: 'No submittals match these filters' });
    expect(heading).toHaveClass('text-lead', 'font-semibold');
    expect(heading.parentElement).toHaveClass('items-start', 'ui-empty');
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });
});

describe('Skeleton layouts (section 14.4.6)', () => {
  it('draws the chart skeleton in its final shape', () => {
    const { container } = render(<ChartSkeleton kind="rows" height={120} />);
    expect(container.querySelectorAll('.ui-ghost').length).toBe(8);
  });
});
