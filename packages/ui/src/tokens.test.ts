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

  it('uses the three-step radius scale: 4 tags, 8 controls, 12 cards, 16 overlays (2xl is an alias)', () => {
    expect(radii).toEqual({ sm: 4, md: 8, lg: 12, xl: 16, '2xl': 16 });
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

  it('shows hover on a clickable surface with a deeper shadow only: nothing moves', () => {
    expect(motionCss).toMatch(/\.ui-lift:hover\s*{[^}]*var\(--shadow-card-hover\)/);
    expect(motionCss).not.toMatch(/\.ui-(lift|clickable):(hover|active)\s*\{[^}]*(transform|translate)/);
    expect(motionCss).not.toMatch(/ui-glare/);
    expect(tokensCss).toMatch(/--radius-card: 0\.75rem/);
  });

  it('turns off the entrance wipes and the rail animation when reduced', () => {
    const reduced = motionCss.slice(
      motionCss.lastIndexOf('@media (prefers-reduced-motion: reduce)'),
    );
    expect(reduced).toMatch(/\.ui-wipe/);
    expect(reduced).toMatch(/\.ui-donut-sweep/);
    expect(reduced).toMatch(/\.ui-rail-bg\s*{\s*transition: none/);
  });

});

describe('nav tokens', () => {
  it('is 248 px expanded and 72 px as a rail', () => {
    expect(tokensCss).toContain('--nav-w-expanded: 248px');
    expect(tokensCss).toContain('--nav-w-collapsed: 72px');
  });
});
