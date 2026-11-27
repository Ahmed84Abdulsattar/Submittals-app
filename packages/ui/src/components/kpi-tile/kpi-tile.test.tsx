import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { KpiTile } from './kpi-tile';

describe('KpiTile', () => {
  it('shows the label, the value it was given and the caption', () => {
    render(<KpiTile label="Approved" value="1,614" caption="of 1,695" tone="approved" />);
    expect(screen.getByText('Approved')).toBeInTheDocument();
    expect(screen.getByText('1,614')).toBeInTheDocument();
    expect(screen.getByText('of 1,695')).toBeInTheDocument();
  });

  it('adds a tone icon so colour is not the only signal', () => {
    const { container } = render(<KpiTile label="Rejected" value="31" tone="rejected" />);
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('becomes a keyboard-operable button when onClick is given', async () => {
    const onClick = vi.fn();
    render(<KpiTile label="Approved" value="1" onClick={onClick} />);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('hides the value and flags busy while loading', () => {
    render(<KpiTile label="Total" value="1,695" loading />);
    expect(screen.queryByText('1,695')).toBeNull();
  });
});

describe('KpiTile layout', () => {
  it('stretches to the row height so a tile without a caption matches its neighbours', () => {
    const { container } = render(
      <div className="grid grid-cols-2">
        <KpiTile label="Total" value="1" caption="of all" />
        <KpiTile label="Plain" value="2" />
        <KpiTile label="Action" value="3" onClick={() => undefined} />
      </div>,
    );
    for (const tile of Array.from(container.querySelector('div')?.children ?? [])) {
      expect(tile).toHaveClass('h-full', 'flex', 'flex-col');
    }
  });
});

describe('KpiTile valueTestId', () => {
  it('marks the element holding the number', () => {
    render(<KpiTile label="Total" value="9" valueTestId="kpi-total-value" />);
    expect(screen.getByTestId('kpi-total-value')).toHaveTextContent('9');
    render(
      <KpiTile
        label="Count"
        value="x"
        countUp={{ to: 7, format: String }}
        valueTestId="kpi-c-value"
      />,
    );
    expect(screen.getByTestId('kpi-c-value')).toHaveTextContent('7');
  });
});

describe('KpiTile summary variant', () => {
  it('shows the percentage first and the count as secondary text', () => {
    render(
      <KpiTile
        label="Approved"
        rate={0.625}
        count={25}
        base={40}
        tone="approved"
        valueTestId="v"
      />,
    );
    expect(screen.getByTestId('v')).toHaveTextContent('62.5%');
    expect(screen.getByText('25 of 40')).toBeInTheDocument();
  });

  it('shows a dash for a zero base, never 0 % or 100 %', () => {
    render(<KpiTile label="Overdue" rate={null} count={0} base={0} valueTestId="v" />);
    expect(screen.getByTestId('v')).toHaveTextContent('–');
    expect(screen.queryByText('0.0%')).toBeNull();
  });

  it('formats one decimal and thousands separators', () => {
    render(<KpiTile label="Under review" rate={1 / 3} count={1200} base={3600} valueTestId="v" />);
    expect(screen.getByTestId('v')).toHaveTextContent('33.3%');
    expect(screen.getByText('1,200 of 3,600')).toBeInTheDocument();
  });

  it('keeps the caption (e.g. the project target) below the count', () => {
    render(<KpiTile label="Rejected" rate={0.08} count={4} base={50} caption="Target 10 %" />);
    expect(screen.getByText('Target 10 %')).toBeInTheDocument();
  });
});
