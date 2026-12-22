import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CountOf, Figure } from './figure';
import { toGlyphs } from './glyphs';

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const glyphText = (el: Element) => el.querySelector('.ui-figure-glyphs')?.textContent;
const FAKE: Parameters<typeof vi.useFakeTimers>[0] = {
  toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
};

describe('Figure (section 14.4.4)', () => {
  it('holds the final value in the accessible text from the start and hides the glyphs', () => {
    stubMotion(false);
    const { container } = render(<Figure value={0.5634} format="percent" animate="roll" />);
    expect(screen.getByText('56.3%')).toHaveClass('sr-only');
    expect(container.querySelector('.ui-figure-glyphs')).toHaveAttribute('aria-hidden', 'true');
    expect(container.textContent).toBe('56.3%');
  });

  it('has exactly one copy of the value as DOM text when static', () => {
    const { container } = render(<Figure value={0.952} format="percent" />);
    expect(container.textContent).toBe('95.2%');
    expect(container.querySelector('.sr-only')).toBeNull();
  });

  it('sets every digit in a fixed slot and separators as static glyphs', () => {
    const { container } = render(<Figure value={1240} />);
    expect(container.querySelectorAll('.ui-fig-slot')).toHaveLength(4);
    expect(container.querySelectorAll('.ui-fig-glyph')).toHaveLength(1);
    expect(glyphText(container)).toBe('1,240');
  });

  it('rolls from 0 on first paint, then each strip points at its digit', () => {
    stubMotion(false);
    vi.useFakeTimers(FAKE);
    const { container } = render(<Figure value={0.563} format="percent" animate="roll" />);
    const strips = () => Array.from(container.querySelectorAll<HTMLElement>('.ui-fig-strip'));
    const digits = () => strips().map((s) => s.style.getPropertyValue('--fig-digit'));
    expect(digits()).toEqual(['0', '0', '0']);
    act(() => vi.advanceTimersByTime(20));
    expect(digits()).toEqual(['5', '6', '3']);
    expect(strips().map((s) => s.style.getPropertyValue('--fig-order'))).toEqual(['0', '1', '2']);
  });

  it('ends a tween on exactly the formatted value', () => {
    stubMotion(false);
    vi.useFakeTimers(FAKE);
    const { container, rerender } = render(<Figure value={0.2} format="percent" animate="tween" />);
    rerender(<Figure value={0.9522} format="percent" animate="tween" />);
    act(() => vi.advanceTimersByTime(100));
    expect(glyphText(container)).not.toBe('95.2%');
    act(() => vi.advanceTimersByTime(600));
    expect(glyphText(container)).toBe('95.2%');
  });

  it('does not animate with reduced motion', () => {
    stubMotion(true);
    const { container } = render(<Figure value={42} animate="roll" />);
    expect(container.querySelector('.ui-fig-strip')).toBeNull();
    expect(glyphText(container)).toBe('42');
  });

  it('ignores the retired data-perf flag: only reduced motion turns the roll off', () => {
    stubMotion(false);
    document.documentElement.dataset.perf = 'low';
    const { container } = render(<Figure value={42} animate="roll" />);
    delete document.documentElement.dataset.perf;
    expect(container.querySelector('.ui-fig-strip')).not.toBeNull();
  });

  it('mutes zero and styles the unit', () => {
    const { container } = render(<Figure value={0} mutedZero />);
    expect(container.firstChild).toHaveClass('text-fg-zero');
    const p = render(<Figure value={0.5} format="percent" unitClassName="text-[0.45em]" />);
    expect(p.container.querySelector('.ui-fig-glyph:last-child')).toHaveClass('text-[0.45em]');
  });

  it('keys glyphs from the end so the least significant digit keeps its identity', () => {
    expect(toGlyphs('9.5%').map((g) => g.key)).toEqual(['4-digit', '3-sep', '2-digit', '1-unit']);
    expect(toGlyphs('10.2%').map((g) => g.key)).toEqual([
      '5-digit',
      '4-digit',
      '3-sep',
      '2-digit',
      '1-unit',
    ]);
  });

  it('CountOf sets "of" muted between the numbers', () => {
    render(<CountOf value={71} base={126} />);
    expect(screen.getByText('of')).toHaveClass('text-fg-muted');
    expect(screen.getByText('126')).toHaveClass('font-medium');
  });
});
