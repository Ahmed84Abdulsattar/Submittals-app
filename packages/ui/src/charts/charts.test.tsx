import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { BarChart } from './bar-chart';
import { domainMax, valueDomain } from './chart-parts';
import { chartColor, chartInk, chartKeyOf } from './chart-theme';
import { DonutChart } from './donut-chart';
import { LineChart } from './line-chart';

const series = [{ key: 'rejected', label: 'Rejected %', color: 'rejected' as const }];
const data = [
  { label: 'Architecture', rejected: 12 },
  { label: 'Structure', rejected: 6 },
];

describe('charts', () => {
  it('names the chart and describes it for assistive tech', () => {
    render(
      <BarChart
        title="Rejection by discipline"
        description="Share rejected"
        data={data}
        series={series}
      />,
    );
    const img = screen.getByRole('img', { name: 'Rejection by discipline' });
    expect(img).toHaveAccessibleDescription('Share rejected');
  });

  it('offers the same numbers as a table', async () => {
    render(
      <BarChart
        title="Rejection by discipline"
        description="Share rejected"
        categoryLabel="Discipline"
        data={data}
        series={series}
        valueFormatter={(v) => `${v}%`}
        target={{ value: 10, label: 'Target 10%' }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }));
    const table = screen.getByRole('table', { name: 'Rejection by discipline' });
    expect(within(table).getByRole('columnheader', { name: 'Discipline' })).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'Architecture' })).toBeInTheDocument();
    expect(within(table).getByText('12%')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show as table' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('lists the target in the legend as text', () => {
    render(
      <LineChart
        title="Trend"
        description="d"
        data={data}
        series={series}
        target={{ value: 10, label: 'Target 10%' }}
      />,
    );
    expect(screen.getByText('Target 10%')).toBeInTheDocument();
  });

  it('lists donut values in the legend and table', async () => {
    render(
      <DonutChart
        title="Status"
        description="d"
        data={[
          { label: 'Approved', value: 1614, color: 'approved' },
          { label: 'Under review', value: 50, color: 'underReview' },
        ]}
      />,
    );
    expect(screen.getByText('1,614')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }));
    expect(screen.getByRole('rowheader', { name: 'Under review' })).toBeInTheDocument();
  });

  it('shows an empty state instead of an empty chart', () => {
    render(<BarChart title="Nothing" description="d" data={[]} series={series} />);
    expect(screen.getByText('No data to chart')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show as table' })).toBeNull();
  });

  it('maps every status letter to the one status palette through tokens, not literals', () => {
    for (const code of ['A', 'B', 'C', 'D', 'E', 'UR', 'NS', 'TR'] as const) {
      expect(chartColor[code]).toBe(`var(--status-${code.toLowerCase()})`);
    }
  });

  it('keeps the old tone keys as aliases of the same colours', () => {
    expect(chartColor.approved).toBe(chartColor.A);
    expect(chartColor.rejected).toBe(chartColor.C);
    expect(chartColor.underReview).toBe(chartColor.UR);
    expect(chartColor.notSubmitted).toBe(chartColor.NS);
    expect(chartColor.information).toBe(chartColor.E);
  });

  it('has an ink colour for every status mark and a letter-only key for buckets', () => {
    expect(chartInk.B).toBe('var(--status-b-ink)');
    expect(chartKeyOf('A·B')).toBe('A');
    expect(chartKeyOf('E·TR')).toBe('E');
    expect(chartKeyOf('ZZ')).toBeUndefined();
  });
});

describe('value axis domain', () => {
  it('reaches the target when every value is below it', () => {
    expect(domainMax(8, { value: 10, label: 'Target 10%' })).toBeGreaterThan(10);
  });

  it('follows the data when it exceeds the target, or when there is no target', () => {
    expect(domainMax(20, { value: 10, label: 'Target' })).toBeGreaterThan(20);
    expect(domainMax(8)).toBeUndefined();
  });
});

describe('value axis domain without a target', () => {
  it('leaves the scale to the chart', () => {
    expect(domainMax(1128)).toBeUndefined();
    expect(valueDomain()).toEqual([0, 'auto']);
  });

  it('rounds the maximum to a round number when a target is set', () => {
    expect(domainMax(1128, { value: 10, label: 'T' })).toBe(1500);
    expect(domainMax(8, { value: 10, label: 'T' })).toBe(12);
  });
});

describe('ChartContainer compact, maxHeight and center', () => {
  it('caps the plot height, tightens the card and centres the plot', () => {
    render(
      <BarChart
        title="T"
        description="d"
        data={data}
        series={series}
        height={400}
        maxHeight={200}
        compact
        center
      />,
    );
    const plot = screen.getByRole('img', { name: 'T' });
    expect(plot.style.height).toBe('200px');
    expect(plot).toHaveClass('my-auto');
    expect(plot.closest('figure')).not.toHaveClass('sm:p-6');
  });
});
