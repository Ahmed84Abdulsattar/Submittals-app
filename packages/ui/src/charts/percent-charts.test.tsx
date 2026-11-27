import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { formatRate } from '../lib/format';
import { PercentBarChart } from './percent-bar-chart';
import { sortRows } from './percent-bar-data';
import { monthInterval, ProgressChart } from './progress-chart';
import type { ChartSeries } from './chart-theme';

const shares: ChartSeries[] = [
  {
    key: 'ab',
    label: 'Approved',
    color: 'A',
    code: 'A·B',
    description: 'Approved or approved as noted',
  },
  { key: 'ur', label: 'Under review', color: 'UR', code: 'UR', description: 'Under review' },
  {
    key: 'cd',
    label: 'Revise / rejected',
    color: 'C',
    code: 'C·D',
    description: 'Revise or rejected',
  },
];

const data = [
  { label: 'Architecture', ab: 0.625, ur: 0.2, cd: 0.075, total: 40 },
  { label: 'Structure', ab: null, ur: null, cd: null, total: 0 },
];

describe('PercentBarChart', () => {
  it('is a named, described group with the legend once in the header (letters as text) and the target in text', () => {
    render(
      <PercentBarChart
        title="Status by discipline"
        description="Share of each discipline"
        data={data}
        series={shares}
        target={{ value: 0.1, label: 'Target 10 %' }}
      />,
    );
    expect(screen.getByRole('group', { name: 'Status by discipline' })).toHaveAccessibleDescription(
      'Share of each discipline',
    );
    // v4 (section 14.2): no chip row; the letters print once in the header end, the Key carries their meaning.
    const legend = screen.getByTitle(/^A·B · /);
    expect(legend.closest('figcaption')).not.toBeNull();
    expect(within(legend).getByText('A·B')).toBeInTheDocument();
    expect(screen.getByText('Target 10 %')).toBeInTheDocument();
  });

  it('gives each bar an accessible summary and the count at its end', () => {
    render(<PercentBarChart title="T" description="d" data={data} series={shares} />);
    expect(
      screen.getByRole('button', {
        name: 'Architecture: A·B 62.5%, UR 20.0%, C·D 7.5%, total 40',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Structure: no data, total 0' })).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
  });

  it('shows the same bar tooltip on keyboard focus, with chips and descriptions', async () => {
    render(<PercentBarChart title="T" description="d" data={data} series={shares} />);
    const bar = screen.getByRole('button', { name: /^Architecture/ });
    bar.focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Approved or approved as noted');
  });

  it('gives the percentages, a dash for a zero base, codes with meanings and the bar count in the table', async () => {
    render(
      <PercentBarChart
        title="Status by discipline"
        description="d"
        categoryLabel="Discipline"
        data={data}
        series={shares}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }));
    const table = screen.getByRole('table', { name: 'Status by discipline' });
    expect(within(table).getByRole('columnheader', { name: 'Total' })).toBeInTheDocument();
    expect(
      within(table).getByRole('columnheader', { name: 'A·B Approved or approved as noted' }),
    ).toBeInTheDocument();
    expect(within(table).getByText('62.5%')).toBeInTheDocument();
    expect(within(table).getByText('40')).toBeInTheDocument();
    expect(within(table).getAllByText('–')).toHaveLength(3);
  });

  it('shows 12 rows and expands in place with Show all (n)', async () => {
    const many = Array.from({ length: 15 }, (_, i) => ({
      label: `Row ${i + 1}`,
      ab: 0.5,
      ur: 0.25,
      cd: 0.25,
      total: i + 1,
    }));
    render(<PercentBarChart title="T" description="d" data={many} series={shares} sort="total" />);
    expect(within(screen.getByRole('list', { name: 'T' })).getAllByRole('listitem')).toHaveLength(
      12,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show all (15)' }));
    expect(within(screen.getByRole('list', { name: 'T' })).getAllByRole('listitem')).toHaveLength(
      15,
    );
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});

describe('sortRows', () => {
  const rows = [
    { label: 'Unassigned', total: 99, cd: 0.9 },
    { label: 'B', total: 5, cd: 0.3 },
    { label: 'A', total: 10, cd: 0.1 },
  ];

  it('keeps the given order by default', () => {
    expect(sortRows(rows, 'given', 'label', 'total').map((r) => r.label)).toEqual([
      'B',
      'A',
      'Unassigned',
    ]);
  });

  it('sorts nominal categories by total descending and by a series share descending', () => {
    expect(sortRows(rows, 'total', 'label', 'total').map((r) => r.label)).toEqual([
      'A',
      'B',
      'Unassigned',
    ]);
    expect(sortRows(rows, { key: 'cd' }, 'label', 'total').map((r) => r.label)).toEqual([
      'B',
      'A',
      'Unassigned',
    ]);
  });

  it('does not change the input', () => {
    const copy = [...rows];
    sortRows(rows, 'total', 'label', 'total');
    expect(rows).toEqual(copy);
  });
});

describe('ProgressChart', () => {
  const progress = [
    { label: 'Nov 2025', submitted: 2, approved: 0, cumulative: 0 },
    { label: 'Dec 2025', submitted: 3, approved: 4, cumulative: null },
  ];
  const props = {
    title: 'Monthly progress',
    description: 'Submitted, approved and cumulative approval',
    data: progress,
    bars: [
      { key: 'submitted', label: 'Submitted', color: 'shopDrawings' as const },
      { key: 'approved', label: 'Approved', color: 'A' as const, code: 'A' },
    ],
    line: { key: 'cumulative', label: 'Cumulative approval %', color: 'shopDrawings' as const },
  };

  it('shows counts and the cumulative approval % in the table', async () => {
    render(<ProgressChart {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }));
    const table = screen.getByRole('table', { name: 'Monthly progress' });
    expect(
      within(table).getByRole('columnheader', { name: 'Cumulative approval %' }),
    ).toBeInTheDocument();
    expect(within(table).getByText('0.0%')).toBeInTheDocument();
    expect(within(table).getByText('–')).toBeInTheDocument();
    expect(within(table).getByText('4')).toBeInTheDocument();
  });

  it('is two stacked panels with their own captions, not one dual-axis chart', () => {
    render(<ProgressChart {...props} />);
    expect(screen.getByRole('img', { name: 'Monthly progress' })).toBeInTheDocument();
    expect(screen.getByText('Submitted and approved per month')).toBeInTheDocument();
    expect(screen.getAllByText('Cumulative approval %').length).toBeGreaterThanOrEqual(2);
  });
});

describe('formatRate', () => {
  it('formats fractions with one decimal and null as a dash', () => {
    expect(formatRate(0.625)).toBe('62.5%');
    expect(formatRate(1)).toBe('100.0%');
    expect(formatRate(null)).toBe('–');
  });
});

const PHONE_MONTHS = 12;
describe('monthInterval', () => {
  it('shows every month when there is room and thins them on a phone', () => {
    expect(monthInterval(900, PHONE_MONTHS)).toBe(0);
    expect(monthInterval(320, PHONE_MONTHS)).toBe(2);
    expect(monthInterval(0, PHONE_MONTHS)).toBe(0);
  });
});

describe('PercentBarChart label position', () => {
  it('puts names above the bars in narrow cards and on request, beside them in wide cards', () => {
    const { container, rerender } = render(
      <PercentBarChart title="T" description="d" data={data} series={shares} />,
    );
    expect(container.querySelector('[role=listitem]')?.className).toContain('@[28rem]:grid-cols');
    rerender(
      <PercentBarChart title="T" description="d" data={data} series={shares} labels="above" />,
    );
    expect(container.querySelector('[role=listitem]')?.className).not.toContain('@[28rem]');
  });
});
