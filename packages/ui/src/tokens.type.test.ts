import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');
const css = ['tokens.css', 'tokens-status.css', 'tokens-motion.css', 'glass.css'].map(read).join(' ');

describe('type scale (crisp at 100 % scale)', () => {
  const sizes = new Map<string, number>();
  const lines = new Map<string, number>();
  for (const m of readFileSync(resolve(process.cwd(), 'src', 'tokens.css'), 'utf8').matchAll(
    /--text-([a-z0-9-]+?)(--line-height)?:\s*([\d.]+)(rem)?;/g,
  )) {
    const px = m[4] ? Number(m[3]) * 16 : Number(m[3]);
    (m[2] ? lines : sizes).set(m[1] ?? '', px);
  }
  // A unitless line height is a ratio of the font size.
  for (const [name, v] of lines) if (v < 4) lines.set(name, v * (sizes.get(name) ?? 1));
  // The 11 px roles are caps at 600 (chip letter, v4 overline), never running text.
  it('has no text below 12 px except the 11 px chip letter and caps overline', () => {
    for (const [name, px] of sizes) expect(px, name).toBeGreaterThanOrEqual(name === 'chip' || name === 'overline' ? 11 : 12);
  });
  it('uses whole-pixel font sizes (kpi tiles aside) and line heights, so baselines sit on the grid', () => {
    for (const [name, px] of sizes) expect(Number.isInteger(px), `size ${name}`).toBe(true);
    for (const [name, px] of lines) expect(Number.isInteger(px), `line ${name}`).toBe(true);
  });
  it('has no hard-coded font sizes below 12 px in components', () => {
    expect(css).not.toMatch(/font-size:\s*(\d|1[01])(\.\d+)?px/);
  });
  it('sets the body colour from the theme token, unlayered, so no utility can pin it to slate in dark', () => {
    const tokens = read('tokens.css');
    expect(tokens).toMatch(/\nbody\s*\{[^}]*color:\s*var\(--fg\)/);
    expect(tokens).toMatch(/-webkit-font-smoothing:\s*antialiased/);
    expect(tokens).toMatch(/text-rendering:\s*optimizeLegibility/);
  });
});
