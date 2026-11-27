import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { KpiTile } from './kpi-tile';

const approved = [
  { code: 'A', description: 'Approved' },
  { code: 'B', description: 'Approved as noted' },
];

describe('KpiTile v2 (hero)', () => {
  it('is a glass plate on the dark panel, with no side stripe', () => {
    const { container } = render(
      <KpiTile variant="hero" label="Approved" rate={0.625} count={25} base={40} />,
    );
    const tile = container.firstElementChild;
    expect(tile).toHaveClass('ui-hero-tile', 'ui-on-dark', 'h-full');
    expect(container.querySelector('.inset-s-0')).toBeNull();
    expect(container.innerHTML).not.toMatch(/w-1\.5/);
  });

  it('shows the letters it counts as chips whose names carry the meaning', () => {
    render(<KpiTile variant="hero" label="Approved" rate={0.5} codes={approved} />);
    expect(screen.getByRole('img', { name: 'A, Approved' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'B, Approved as noted' })).toBeInTheDocument();
  });

  it('keeps the label to two lines at most with the full text in the title', () => {
    render(<KpiTile variant="hero" label="Revise and resubmit" value="3" />);
    const label = screen.getByText('Revise and resubmit');
    expect(label).toHaveClass('line-clamp-2');
    expect(label).toHaveAttribute('title', 'Revise and resubmit');
  });

  it('splits the percent sign from the figure but keeps the text content', () => {
    render(<KpiTile label="Approved" rate={0.625} valueTestId="v" />);
    expect(screen.getByTestId('v')).toHaveTextContent('62.5%');
    expect(screen.getByText('%')).toHaveClass('opacity-70');
  });

  it('draws the meter from the API rate in the chosen colour, and none for a zero base', () => {
    const { container, rerender } = render(
      <KpiTile variant="hero" label="Overdue" rate={0.25} meter="aqua" />,
    );
    const fill = container.querySelector<HTMLElement>('span[aria-hidden] > span');
    expect(fill?.style.inlineSize).toBe('25%');
    expect(fill?.style.background).toContain('--color-aqua');
    rerender(<KpiTile variant="hero" label="Overdue" rate={null} meter="aqua" />);
    expect(container.querySelector('span[aria-hidden] > span')).toBeNull();
  });

  it('colours a default-variant meter from the theme variable', () => {
    const { container } = render(<KpiTile label="Approved" rate={0.5} meter="A" />);
    expect(container.querySelector<HTMLElement>('span[aria-hidden] > span')?.style.background).toBe(
      'var(--status-a)',
    );
  });

  it('uses the DARK palette for meters and chips on the hero, whatever the page theme', () => {
    const { container } = render(
      <KpiTile
        variant="hero"
        label="Under review"
        rate={0.5}
        meter="UR"
        codes={[{ code: 'UR' }]}
      />,
    );
    // dark UR mark #6FC1F6, not the light #005381 that is invisible on the slate plate
    expect(container.querySelector<HTMLElement>('span[aria-hidden] > span')?.style.background).toBe(
      'rgb(111, 193, 246)',
    );
    expect(screen.getByRole('img', { name: 'UR' }).style.background).toBe('rgb(111, 193, 246)');
  });

  it('puts the letter chips on the value row so the label never shares its line', () => {
    render(
      <KpiTile
        variant="hero"
        label="Revise and resubmit"
        rate={0.1}
        codes={[{ code: 'C' }, { code: 'D' }]}
        valueTestId="v"
      />,
    );
    const row = screen.getByTestId('v').parentElement as HTMLElement;
    expect(row).toContainElement(screen.getByRole('img', { name: 'C' }));
    expect(
      screen.getByText('Revise and resubmit').parentElement?.parentElement,
    ).not.toContainElement(screen.getByRole('img', { name: 'C' }));
  });

  it('shows a two-part split with counts for Total', () => {
    render(
      <KpiTile
        variant="hero"
        label="Total"
        value="1,695"
        split={[
          { label: 'SD', value: 1200 },
          { label: 'MS', value: 495 },
        ]}
      />,
    );
    expect(screen.getByText('SD 1,200')).toBeInTheDocument();
    expect(screen.getByText('MS 495')).toBeInTheDocument();
  });

  it('shows the caption with its icon (Excel saved time on Overdue)', () => {
    const { container } = render(
      <KpiTile
        label="Overdue"
        rate={0.1}
        caption="Excel saved 19 Oct 2026, 09:00"
        captionIcon="clock"
      />,
    );
    expect(screen.getByText('Excel saved 19 Oct 2026, 09:00')).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('is a keyboard-operable button marked interactive for the hover lift', async () => {
    const onClick = vi.fn();
    render(<KpiTile variant="hero" label="Approved" value="1" onClick={onClick} />);
    const tile = screen.getByRole('button');
    expect(tile).toHaveAttribute('data-interactive', 'true');
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('ends exactly on the formatted API rate under reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(<KpiTile label="Approved" rate={1 / 3} valueTestId="v" />);
    expect(screen.getByTestId('v')).toHaveTextContent('33.3%');
    vi.unstubAllGlobals();
  });
});
