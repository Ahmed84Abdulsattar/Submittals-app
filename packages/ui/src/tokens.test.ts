import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { colors, fontWeights, motion, radii } from './tokens';

describe('brand tokens', () => {
  it('uses the Innovo primary colours', () => {
    expect(colors.slate).toBe('#122023');
    expect(colors.aqua).toBe('#9EF3EE');
  });

  it('never exposes a weight above SemiBold', () => {
    expect(Math.max(...Object.values(fontWeights))).toBe(600);
  });

  it('uses the v2 radius scale: 4, 8, 12, 16 cards, 24 hero tray', () => {
    expect(radii).toEqual({ sm: 4, md: 8, lg: 12, xl: 16, '2xl': 24 });
  });
});

const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');
const motionCss = read('tokens-motion.css');
const tokensCss = read('tokens.css');

describe('motion tokens', () => {
  it('defines the five durations, the easings and the hover shadow', () => {
    for (const name of [
      '--motion-instant: 100ms',
      '--motion-fast: 150ms',
      '--motion-base: 220ms',
      '--motion-slow: 400ms',
      '--motion-entrance: 600ms',
      '--ease-out: cubic-bezier(0.25, 1, 0.5, 1)',
      '--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)',
      '--ease-in: cubic-bezier(0.5, 0, 0.75, 0)',
      '--ease-brand:',
    ]) {
      expect(motionCss).toContain(name);
    }
    expect(tokensCss).toContain('--shadow-card-hover:');
    expect(motion).toMatchObject({ instant: 100, fast: 150, base: 220, slow: 400, entrance: 600 });
  });

  it('has no bounce or elastic curve: no cubic-bezier with a negative control point', () => {
    expect(motionCss).not.toMatch(/cubic-bezier\([^)]*-\d/);
  });

  it('lifts on hover with both transform and a deeper shadow, and drops only the movement when reduced', () => {
    expect(motionCss).toMatch(
      /\.ui-lift:hover\s*{[^}]*translateY\(-2px\)[^}]*var\(--shadow-card-hover\)/,
    );
    const reduced = motionCss.slice(
      motionCss.lastIndexOf('@media (prefers-reduced-motion: reduce)'),
    );
    expect(reduced).toMatch(/\.ui-lift:hover[^}]*transform: none/);
    expect(reduced).not.toMatch(/\.ui-lift:hover[^}]*box-shadow: none/);
  });

  it('turns off the glare, the sweep, the entrance wipes and the rail animation when reduced', () => {
    const reduced = motionCss.slice(
      motionCss.lastIndexOf('@media (prefers-reduced-motion: reduce)'),
    );
    expect(reduced).toMatch(/\.ui-hero-sweep/);
    expect(reduced).toMatch(/\.ui-wipe/);
    expect(reduced).toMatch(/\.ui-donut-sweep/);
    expect(reduced).toMatch(/\.ui-hero-tile::before\s*{\s*display: none/);
    expect(reduced).toMatch(/\.ui-rail-bg\s*{\s*transition: none/);
  });

  it('only animates the glare on fine pointers', () => {
    expect(motionCss).toMatch(/@media \(hover: hover\) and \(pointer: fine\)/);
  });
});

describe('nav tokens', () => {
  it('is 248 px expanded and 72 px as a rail', () => {
    expect(tokensCss).toContain('--nav-w-expanded: 248px');
    expect(tokensCss).toContain('--nav-w-collapsed: 72px');
  });
});
