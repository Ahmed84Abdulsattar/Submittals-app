import { act, renderHook, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useChartMotion } from './charts/chart-theme';
import { Field } from './components/field/field';
import { FilterBar } from './components/filters/filter-bar';
import { Input } from './components/input/input';
import { SegmentedControl } from './components/segmented-control/segmented-control';

const css = ['tokens-motion.css', 'glass.css', 'tokens.css']
  .map((f) => readFileSync(resolve(process.cwd(), 'src', f), 'utf8'))
  .join('\n');

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Field geometry (section 10.2)', () => {
  it('has a 20 px label line with an info icon button and tooltip, and no hint under the control', async () => {
    render(<Input label="From" info="Date submitted; not-submitted rows use the planned date" />);
    const label = screen.getByText('From');
    expect(label.parentElement).toHaveClass('h-5');
    const info = screen.getByRole('button', { name: 'More information' });
    await userEvent.hover(info);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('planned date');
  });

  it('turns a hint into the info icon in the inline layout and never shows a message under it', () => {
    render(
      <Input
        label="Search"
        hint="Title, description or recommendation"
        error="Bad"
        layout="inline"
      />,
    );
    expect(screen.getByRole('button', { name: 'More information' })).toBeInTheDocument();
    expect(screen.queryByText('Bad')).toBeNull();
    expect(document.querySelector('p')).toBeNull();
  });

  it('a FilterBar makes its fields inline', () => {
    render(<FilterBar primary={<Input label="Search" hint="Free text" />} />);
    expect(screen.getByRole('button', { name: 'More information' })).toBeInTheDocument();
    expect(screen.queryByText('Free text', { selector: 'p' })).toBeNull();
  });

  it('reserves a 20 px message slot in multi-column form rows so errors never shift neighbours', () => {
    const { container, rerender } = render(<Input label="A" reserveMessage />);
    expect(container.querySelector('.min-h-5')).not.toBeNull();
    rerender(<Input label="A" reserveMessage error="Required" />);
    expect(screen.getByText('Required')).toBeInTheDocument();
    expect(container.querySelector('.min-h-5')).not.toBeNull();
  });

  it('keeps single-column stacked fields as before (hint under the control)', () => {
    render(
      <Field label="Name" hint="As on the passport">
        {(c) => <input {...c} />}
      </Field>,
    );
    expect(screen.getByText('As on the passport')).toBeInTheDocument();
  });

  it('the segmented control can carry the same visible label line', () => {
    render(
      <SegmentedControl
        label="Log"
        showLabel
        info="Which log"
        options={[{ value: 'a', label: 'A' }]}
      />,
    );
    expect(screen.getByText('Log').parentElement).toHaveClass('h-5');
    expect(screen.getByRole('button', { name: 'More information' })).toBeInTheDocument();
  });
});

describe('chart draw-in then morph', () => {
  it('v4: draws bars over 700 ms (lines 900) on first view and morphs in 360 ms ease-in-out afterwards', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { result } = renderHook(() => useChartMotion());
    expect(result.current.animationDuration).toBe(700);
    expect(result.current.isAnimationActive).toBe(true);
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(result.current.animationDuration).toBe(360);
    expect(result.current.animationEasing).toBe('ease-in-out');
    const line = renderHook(() => useChartMotion('line'));
    expect(line.result.current.animationDuration).toBe(900);
  });

  it('paints final state with reduced motion', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('reduce'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { result } = renderHook(() => useChartMotion());
    expect(result.current.isAnimationActive).toBe(false);
  });
});

describe('v2.2 css', () => {
  it('keeps the aura static, so no infinite animation holds text on GPU layers (crisp ClearType at 1x)', () => {
    expect(css).not.toMatch(/ui-drift/);
    expect(css).not.toMatch(/\.ui-aura[^{]*\{[^}]*animation/);
  });

  it('puts the raised shadow on a ::before layer cross-faded by opacity, and presses to 0.98', () => {
    expect(css).toMatch(
      /\.ui-clickable::before\s*{[^}]*box-shadow: var\(--glass-card-shadow-hover, var\(--shadow-raised\)\)[^}]*opacity: 0/,
    );
    expect(css).toMatch(/\.ui-clickable:active\s*{[^}]*scale\(0\.98\)/);
  });

  it('rises 12 px with a 450 ms spring and sweeps the skeleton band with transform', () => {
    expect(css).toMatch(/@keyframes ui-rise\s*{\s*from\s*{\s*transform: translateY\(12px\)/);
    expect(css).toContain('--motion-reveal: 450ms');
    expect(css).toMatch(/ui-skeleton-sweep[\s\S]*translateX\(100%\)/);
    expect(css).toContain('--opacity-disabled: 0.4');
  });

  it('turns every v2.2 animation off under reduced motion', () => {
    const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    for (const name of [
      '.ui-grow-y',
      '.ui-letter-in',
      '.ui-marker-pop',
      '.ui-skeleton::after',
      '.ui-glare::after',
      '.ui-clickable',
    ]) {
      expect(reduced, name).toContain(name);
    }
  });
});
