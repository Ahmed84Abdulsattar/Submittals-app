import { act, render, renderHook, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyLine, EmptyState } from './components/empty-state/empty-state';
import { ChartSkeleton, LedgerSkeleton, useLoadingGate } from './components/feedback/skeleton-layouts';
import { LifecycleTrack } from './components/lifecycle-track/lifecycle-track';
import { RevisionRibbon } from './components/revision-ribbon/revision-ribbon';
import { TitleBlock } from './components/title-block/title-block';

const css = readFileSync(resolve(__dirname, 'craft.css'), 'utf8');

afterEach(() => vi.useRealTimers());

describe('TitleBlock (section 14.3)', () => {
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
    expect(screen.getByText('Rejection target').closest('[data-entrance-step]')).toHaveAttribute('data-entrance-step', 'title');
  });
  it('gives the cells their own ruled row that wraps (never squeezed next to the title, audit 2026-11-23)', () => {
    expect(css).toMatch(/\.ui-title-block\s*\{[^}]*grid-template-areas:\s*'lead actions'\s*'cells cells'/);
    expect(css).toMatch(/\.ui-tb-cells\s*\{[^}]*grid-template-columns: repeat\(auto-fit, minmax\(9\.5rem, 1fr\)\)/);
  });
});

describe('RevisionRibbon', () => {
  const revisions = [
    { rev: '0', code: 'C', description: 'Revise and resubmit', days: 21 },
    { rev: '1', code: 'B', description: 'Approved as noted', days: 9, latest: true },
  ];
  it('lists every revision with its code and days, rings the latest, and draws the links in order', () => {
    render(<RevisionRibbon label="Revisions of ARC-0023" revisions={revisions} />);
    const list = screen.getByRole('list', { name: 'Revisions of ARC-0023' });
    expect(within(list).getByText('R0')).toBeInTheDocument();
    expect(list.textContent).toContain('21 d');
    expect(within(list).getByText('(latest)')).toHaveClass('sr-only');
    expect(list.querySelector('.ui-ribbon-latest')).not.toBeNull();
    expect(list.querySelectorAll('.ui-ribbon-link')).toHaveLength(1);
    expect(css).toMatch(/\.ui-ribbon-link\s*\{[^}]*ui-grow-x 240ms/);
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

describe('EmptyState v4 (section 14.5)', () => {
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
  it('collapses a section with nothing in it to one line with a check', () => {
    render(<EmptyLine>No rows to review · every row was read</EmptyLine>);
    expect(screen.getByText('No rows to review · every row was read').parentElement?.tagName).toBe('P');
  });
});

describe('Skeleton layouts (section 14.4.6)', () => {
  it('waits 200 ms before showing and then keeps the skeleton at least 300 ms', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ loading }) => useLoadingGate(loading), { initialProps: { loading: true } });
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(210));
    expect(result.current).toBe(true);
    rerender({ loading: false });
    act(() => vi.advanceTimersByTime(100));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(250));
    expect(result.current).toBe(false);
  });
  it('never flashes for a quick load', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ loading }) => useLoadingGate(loading), { initialProps: { loading: true } });
    act(() => vi.advanceTimersByTime(100));
    rerender({ loading: false });
    act(() => vi.advanceTimersByTime(500));
    expect(result.current).toBe(false);
  });
  it('draws the ledger and chart skeletons in their final shapes', () => {
    const { container } = render(
      <>
        <LedgerSkeleton />
        <ChartSkeleton kind="rows" height={120} />
      </>,
    );
    expect(container.querySelectorAll('.ui-skeleton').length).toBeGreaterThanOrEqual(8);
    expect(container.querySelectorAll('.ui-ghost').length).toBe(8);
  });
});
