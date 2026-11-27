import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BarChart } from './bar-chart';
import { CUT_ABOVE, CUT_BELOW, cutRadius, cutRows, wholeValue } from './bar-target-cut';

const rows = [
  { label: 'i128', rate: 14 },
  { label: 'i121', rate: 6 },
  { label: 'i130', rate: null },
];

describe('BarChart target cut', () => {
  it('splits every bar at the target: the part beyond it only takes the rejected colour', () => {
    const cut = cutRows(rows, 'rate', 10);
    expect(cut[0]).toMatchObject({ [CUT_BELOW]: 10, [CUT_ABOVE]: 4, rate: 14 });
    expect(cut[1]).toMatchObject({ [CUT_BELOW]: 6, [CUT_ABOVE]: 0 });
    expect(cut[2]).toMatchObject({ [CUT_BELOW]: null, [CUT_ABOVE]: null });
  });

  it('rounds only the outer end of a bar', () => {
    const [over, under] = cutRows(rows, 'rate', 10);
    expect(cutRadius(over ?? {}, true)).toEqual({ below: [0, 0, 0, 0], above: [0, 6, 6, 0] });
    expect(cutRadius(under ?? {}, true).below).toEqual([0, 6, 6, 0]);
  });

  it('shows the whole value in the tooltip of the part below the target', () => {
    const [over] = cutRows(rows, 'rate', 10);
    expect(wholeValue(10, { dataKey: CUT_BELOW, payload: over }, 'rate')).toBe(14);
    expect(wholeValue(7, { dataKey: 'other' }, 'rate')).toBe(7);
  });

  it('drops the legend row in the cut form and keeps it for the whole-bar form', () => {
    const props = {
      title: 'Rejection vs target',
      description: 'd',
      data: rows,
      series: [{ key: 'rate', label: 'Rejected', color: 'C' as const }],
      target: { value: 10, label: 'Target 10%' },
      horizontal: true,
    };
    const { unmount } = render(<BarChart {...props} emphasis={{ above: 'C', below: 'steel' }} />);
    expect(screen.queryByText('Above target')).toBeNull();
    unmount();
    render(<BarChart {...props} emphasis={{ above: 'C', below: 'steel', mode: 'whole' }} />);
    expect(screen.getByText('Above target')).toBeInTheDocument();
  });
});
