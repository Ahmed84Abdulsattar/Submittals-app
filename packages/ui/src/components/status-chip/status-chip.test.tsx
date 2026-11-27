import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { statusColor, statusKeyOf } from '../../status-map';
import { Badge } from '../badge/badge';
import { StatusChip } from './status-chip';

describe('status map', () => {
  it('has one colour per letter and resolves bucket labels to the same colours', () => {
    expect(statusColor.A.mark).toBe('var(--status-a)');
    expect(statusColor.UR.edge).toBe('var(--status-ur-edge)');
    expect(statusKeyOf('A·B')).toBe('A');
    expect(statusKeyOf('C·D')).toBe('C');
    expect(statusKeyOf('E·TR')).toBe('E');
    expect(statusKeyOf('ur')).toBe('UR');
    expect(statusKeyOf('Q')).toBeUndefined();
  });
});

describe('StatusChip', () => {
  it('shows the letter only; the meaning is in the title and the accessible name', () => {
    render(<StatusChip code="B" description="Approved as noted" />);
    const chip = screen.getByRole('img', { name: 'B, Approved as noted' });
    expect(chip).toHaveTextContent('B');
    expect(chip).not.toHaveTextContent('Approved');
    expect(chip).toHaveAttribute('title', 'Approved as noted');
  });

  it('takes its colours from the status map through variables, not literals', () => {
    render(<StatusChip code="C" description="Revise" />);
    const chip = screen.getByRole('img');
    expect(chip.style.background).toBe('var(--status-c)');
    expect(chip.style.color).toBe('var(--status-c-ink)');
    expect(chip.style.borderColor).toBe('var(--status-c-edge)');
  });

  it('draws Terminated as an outline chip', () => {
    render(<StatusChip code="TR" description="Terminated" />);
    const chip = screen.getByRole('img');
    expect(chip.style.background).toBe('transparent');
    expect(chip.style.borderColor).toBe('var(--status-tr-edge)');
  });

  it('renders an unknown code as a grey ? chip and warns once, never a fallback colour', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { rerender } = render(<StatusChip code="QQ" />);
    expect(screen.getByRole('img', { name: 'Unknown status QQ' })).toHaveTextContent('?');
    rerender(<StatusChip code="QQ" />);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('opens a tooltip with the description on hover and keyboard focus, and Esc closes it', async () => {
    render(<StatusChip code="UR" description="Under review" tooltip />);
    await userEvent.tab();
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('Under review');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
    await userEvent.hover(screen.getByRole('button', { name: 'UR, Under review' }));
    expect(await screen.findByRole('tooltip')).toBeInTheDocument();
  });
});

describe('Badge with the status map', () => {
  it('colours a known letter from the map and keeps icon + text', () => {
    render(<Badge status={{ code: 'B', label: 'Approved as noted', tone: 'approved' }} />);
    const badge = screen.getByText('Approved as noted').parentElement as HTMLElement;
    expect(badge.style.borderColor).toBe('var(--status-b-edge)');
    // Solid, never translucent: the mark mixed into the card colour.
    expect(badge.style.background).toContain('color-mix(in srgb, var(--status-b)');
    expect(badge.style.background).toContain('var(--bg-card)');
    expect(badge.querySelector('svg')).not.toBeNull();
  });

  it('falls back to the tone classes for a code outside the palette', () => {
    render(<Badge status={{ code: 'X1', label: 'Custom', tone: 'neutral' }} />);
    expect(screen.getByText('Custom').parentElement).toHaveClass('border-neutral');
  });
});
