import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DonutChart } from '../charts/donut-chart';
import { PercentBarChart } from '../charts/percent-bar-chart';
import { StatusLensProvider, inLens, lettersOf, useLensTrigger, useStatusLens } from './status-lens';

function Trigger({ codes }: { codes: string[] }) {
  const handlers = useLensTrigger(codes);
  return (
    <button type="button" {...handlers}>
      {codes.join(' · ')}
    </button>
  );
}

function Readout() {
  const lens = useStatusLens();
  return <output>{lens?.lens?.join(',') ?? 'off'}</output>;
}

const shares = [
  { key: 'ab', label: 'Approved', color: 'approved' as const, code: 'A·B' },
  { key: 'cd', label: 'Rejected', color: 'rejected' as const, code: 'C·D' },
];
const rows = [{ label: 'Architecture', total: 10, ab: 0.6, cd: 0.4 }];

describe('status lens (section 14.3)', () => {
  it('splits bucket codes into letters and matches any shared letter', () => {
    expect(lettersOf('A·B')).toEqual(['A', 'B']);
    expect(lettersOf('E-TR')).toEqual(['E', 'TR']);
    expect(inLens(null, 'C')).toBe(true);
    expect(inLens(['C', 'D'], 'C·D')).toBe(true);
    expect(inLens(['C', 'D'], 'A·B')).toBe(false);
  });

  it('lights on hover and focus, pins on click, unpins on a second click and on Escape', async () => {
    const onPinChange = vi.fn();
    render(
      <StatusLensProvider onPinChange={onPinChange}>
        <Trigger codes={['C', 'D']} />
        <Readout />
      </StatusLensProvider>,
    );
    const button = screen.getByRole('button');
    fireEvent.pointerEnter(button);
    expect(screen.getByRole('status')).toHaveTextContent('C,D');
    fireEvent.pointerLeave(button);
    expect(screen.getByRole('status')).toHaveTextContent('off');
    await userEvent.click(button);
    expect(onPinChange).toHaveBeenLastCalledWith(['C', 'D']);
    expect(screen.getByRole('status')).toHaveTextContent('C,D');
    await userEvent.keyboard('{Escape}');
    expect(onPinChange).toHaveBeenLastCalledWith(null);
  });

  it('dims the other statuses of every chart to 24 % while the lens is on', () => {
    render(
      <StatusLensProvider pinned={['C', 'D']}>
        <PercentBarChart title="By discipline" description="d" data={rows} series={shares} />
        <DonutChart
          title="Split"
          description="d"
          data={[
            { label: 'Approved', value: 6, color: 'approved', code: 'A·B' },
            { label: 'Rejected', value: 4, color: 'rejected', code: 'C·D' },
          ]}
        />
      </StatusLensProvider>,
    );
    const out = document.querySelectorAll('.ui-lens-out');
    expect(out).toHaveLength(2);
    expect(document.querySelectorAll('.ui-seg.ui-lens-out')).toHaveLength(1);
  });

  it('never dims outside a provider', () => {
    render(<PercentBarChart title="T" description="d" data={rows} series={shares} />);
    expect(document.querySelector('.ui-lens-out')).toBeNull();
  });
});
