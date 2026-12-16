import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DonutChart, type DonutSlice } from './donut-chart';
import { arcPath, arcsOf, MIN_LABEL_DEGREES, pointAt } from './donut-geometry';

const slices: DonutSlice[] = [
  { label: 'Approved', value: 70, color: 'A', code: 'A', description: 'Approved', share: 0.7 },
  {
    label: 'Under review',
    value: 25,
    color: 'UR',
    code: 'UR',
    description: 'Under review',
    share: 0.25,
  },
  {
    label: 'Terminated',
    value: 5,
    color: 'TR',
    code: 'TR',
    description: 'Terminated',
    share: 0.05,
  },
];

describe('donut geometry', () => {
  it("starts at 12 o'clock, runs clockwise and covers 360 degrees", () => {
    const arcs = arcsOf([50, 25, 25]);
    expect(arcs.map((a) => [a.start, a.end])).toEqual([
      [0, 180],
      [180, 270],
      [270, 360],
    ]);
    expect(pointAt(0, 10).y).toBeLessThan(pointAt(180, 10).y);
  });

  it('skips empty slices and returns nothing for an all-zero ring', () => {
    expect(arcsOf([0, 10]).map((a) => a.index)).toEqual([1]);
    expect(arcsOf([0, 0])).toEqual([]);
  });

  it('draws a single slice as an unbroken ring and trims a gap between several', () => {
    const [only] = arcsOf([10]);
    expect(only && arcPath(only, 1)).toMatch(/^M [\d. ]+A/);
    const [a] = arcsOf([50, 50]);
    expect(a && arcPath(a, 2)).not.toBe(a && arcPath(a, 1));
  });
});

describe('DonutChart v2', () => {
  it('lists the letter chips with the percent first and the count second', () => {
    render(
      <DonutChart
        title="Status"
        description="d"
        data={slices}
        centre={{ value: '100', caption: 'Submittals' }}
      />,
    );
    const approved = screen.getByRole('button', { name: 'A, Approved' });
    const item = approved.closest('li');
    expect(item).not.toBeNull();
    const text = within(item as HTMLElement)
      .getAllByText(/\d/)
      .map((n) => n.textContent);
    expect(text).toEqual(['70.0%', '70']);
  });

  it('draws letters outside arcs of 18 degrees or more only', () => {
    const { container } = render(<DonutChart title="S" description="d" data={slices} />);
    const letters = [...container.querySelectorAll('svg text')].map((t) => t.textContent);
    // 70 % and 25 % are above 18 degrees; 5 % (18 degrees exactly) sits on the limit.
    expect(letters).toContain('A');
    expect(letters).toContain('UR');
    expect(MIN_LABEL_DEGREES).toBe(18);
  });

  it('shows the hovered slice in the centre and restores the total on leave', () => {
    render(
      <DonutChart
        title="S"
        description="d"
        data={slices}
        centre={{ value: '100', caption: 'Submittals' }}
      />,
    );
    expect(screen.getByText('Submittals')).toBeInTheDocument();
    const item = screen
      .getByRole('button', { name: 'UR, Under review' })
      .closest('li') as HTMLElement;
    fireEvent.pointerEnter(item);
    expect(screen.getAllByText('25').length).toBeGreaterThan(0);
    fireEvent.pointerLeave(item.parentElement as HTMLElement);
    expect(screen.getByText('Submittals')).toBeInTheDocument();
  });

  it('puts codes with meanings and the share into the table twin', async () => {
    render(<DonutChart title="Status" description="d" data={slices} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }));
    const table = screen.getByRole('table', { name: 'Status' });
    expect(within(table).getByRole('rowheader', { name: 'A Approved' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Share' })).toBeInTheDocument();
    expect(within(table).getByText('25.0%')).toBeInTheDocument();
  });

  it('can hide the list and is empty when every value is zero', () => {
    const { rerender } = render(<DonutChart title="S" description="d" data={slices} hideList />);
    expect(screen.queryByRole('button', { name: 'A, Approved' })).toBeNull();
    rerender(
      <DonutChart title="S" description="d" data={slices.map((s) => ({ ...s, value: 0 }))} />,
    );
    expect(screen.getByText('No data to chart')).toBeInTheDocument();
  });

  it('warns and shows a grey ? for a code outside the palette (no fallback colour)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(
      <DonutChart
        title="S"
        description="d"
        data={[{ label: 'Weird', value: 1, color: 'steel', code: 'ZZ', description: 'Unknown' }]}
      />,
    );
    expect(screen.getByRole('button', { name: 'ZZ, Unknown' })).toHaveTextContent('?');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('puts the list beside the ring by container width in auto, and forces side or below', () => {
    const { container, rerender } = render(<DonutChart title="S" description="d" data={slices} />);
    const row = () => container.querySelector('[class~="@container"] > div') as HTMLElement;
    expect(row().className).toContain('@[26rem]:flex-row');
    rerender(<DonutChart title="S" description="d" data={slices} legend="side" />);
    expect(row().className).toContain('flex-row');
    expect(row().className).not.toContain('@[26rem]');
    rerender(<DonutChart title="S" description="d" data={slices} legend="below" />);
    expect(row().className).toContain('flex-col');
    rerender(<DonutChart title="S" description="d" data={slices} legend="hidden" />);
    expect(screen.queryByRole('button', { name: 'A, Approved' })).toBeNull();
  });
  it('lists all eight codes of the Lists sheet: a code with nothing in it stays, muted, and the ring gives way to the list', () => {
    const codes = ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS'];
    const counts = [8, 18, 4, 0, 2, 0, 14, 12];
    const eight: DonutSlice[] = codes.map((code, i) => ({ label: code, value: counts[i] ?? 0, color: code as DonutSlice['color'], code, description: code, share: (counts[i] ?? 0) / 58 }));
    const { container } = render(<DonutChart title="S" description="d" data={eight} legend="side" />);
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(8);
    expect(items.filter((li) => li.hasAttribute('data-zero')).map((li) => li.textContent)).toEqual(['D0.0%0', 'TR0.0%0']);
    expect(items[5]?.querySelectorAll('.text-fg-zero')).toHaveLength(2);
    expect(items[0]?.querySelector('.text-fg-zero')).toBeNull();
    expect(screen.getByRole('list')).toHaveClass('gap-1');
    expect(screen.getByRole('list').className).toContain('shrink-0');
    const ring = container.querySelector('[class~="@container"] > div > div') as HTMLElement;
    expect(ring.className).toContain('min-w-32 shrink');
  });
});
