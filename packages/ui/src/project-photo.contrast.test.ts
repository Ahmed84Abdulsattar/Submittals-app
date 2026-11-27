import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { composite, contrastRatio, parseHex } from './lib/contrast';
import { MOSAIC_DWELL_MS } from './components/project-photo/use-mosaic-cycle';

/*
 * D43: text on a project photo must stay AA on ANY photo. Light text loses contrast as the photo gets lighter, so the
 * worst case is a pure white photo: every check composites the fade (or the tile layers) over #ffffff.
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');
const css = ['project-photo.css', 'project-mosaic.css']
  .map(read)
  .join(' ')
  .replace(/\/\*[\s\S]*?\*\//g, '');

function vars(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (
      !(b[1] ?? '')
        .split(',')
        .map((x) => x.trim())
        .includes(selector)
    )
      continue;
    for (const m of (b[2] ?? '').matchAll(/--([a-z0-9-]+):\s*([^;]+);/g))
      out[m[1] ?? ''] = (m[2] ?? '').trim();
  }
  return out;
}

const root = vars(':root');
const theme = vars('@theme static');
const v = (name: string): string => {
  const value = root[name];
  if (!value) throw new Error(`--${name} is not defined`);
  return value;
};

/** Opaque colour of layers stacked bottom to top. */
function stack(base: string, ...over: string[]): string {
  let acc = parseHex(base);
  for (const hex of over) acc = composite(parseHex(hex), acc);
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return '#' + h(acc.r) + h(acc.g) + h(acc.b);
}

const AA = 4.5;
const WHITE_PHOTO = '#ffffff';

describe('D43 photo banner text, AA over a white photo', () => {
  // The content block starts 200 px above the bottom edge; the fade is at least --photo-fade-content there.
  const content = stack(WHITE_PHOTO, v('photo-fade-content'));
  const bottom = stack(WHITE_PHOTO, v('photo-fade-base'));

  it('keeps the fade bottom-heavy (.25 top, .55 mid, at least .85 under the content)', () => {
    const alpha = (name: string) => parseHex(v(name)).a;
    expect(alpha('photo-fade-top')).toBeCloseTo(0.25, 1);
    expect(alpha('photo-fade-mid')).toBeCloseTo(0.55, 1);
    expect(alpha('photo-fade-content')).toBeGreaterThanOrEqual(0.85);
    expect(alpha('photo-fade-base')).toBeGreaterThanOrEqual(alpha('photo-fade-content'));
  });

  it.each([
    ['title', 'photo-fg'],
    ['subtitle', 'photo-fg-muted'],
    ['accent line', 'photo-accent'],
  ])('%s stays at 4.5:1 or more where the content sits', (_label, token) => {
    expect(contrastRatio(v(token), content)).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(v(token), bottom)).toBeGreaterThanOrEqual(AA);
  });

  it('keeps the glass code pill and the solid month pill legible', () => {
    expect(contrastRatio(v('photo-fg'), stack(content, v('photo-pill')))).toBeGreaterThanOrEqual(
      AA,
    );
    expect(contrastRatio(v('photo-accent'), v('photo-pill-accent'))).toBeGreaterThanOrEqual(AA);
  });

  it('keeps the mosaic content column, the tile code label and the pause button legible', () => {
    expect(contrastRatio(v('photo-fg-muted'), v('photo-deep'))).toBeGreaterThanOrEqual(AA);
    expect(
      contrastRatio(v('photo-fg'), stack(WHITE_PHOTO, v('photo-tile-label'))),
    ).toBeGreaterThanOrEqual(AA);
  });

  it('keeps the thumbnail code readable on the fallback tile', () => {
    expect(contrastRatio(v('photo-fg'), v('photo-deep'))).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(v('photo-fg'), v('photo-deep-end'))).toBeGreaterThanOrEqual(AA);
  });

  it('adds no new colour: every hex is the deep ocean, the dark canvas, ocean, aqua, white or the aqua mix', () => {
    const allowed = new Set(['0a3440', '061113', '208aae', '9ef3ee', 'ffffff', '25565f']);
    const hexes = [...css.matchAll(/#([0-9a-f]{6})(?:[0-9a-f]{2})?\b/gi)].map((m) =>
      (m[1] ?? '').toLowerCase(),
    );
    expect(hexes.length).toBeGreaterThan(0);
    expect(hexes.filter((h) => !allowed.has(h))).toEqual([]);
  });
});

describe('D43 photo motion tokens', () => {
  it('mirrors the mosaic dwell in JS', () => {
    expect(theme['dur-mosaic-dwell']).toBe(`${MOSAIC_DWELL_MS}ms`);
  });

  it('turns off the Ken Burns settle and the tile drift under reduced motion', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\[data-kenburns\][^{]*\{\s*animation: none/);
    expect(css).toMatch(
      /prefers-reduced-motion: reduce\)\s*\{\s*\.ui-mosaic-tile \.ui-photo-img,[^{]*\{\s*transform: none/,
    );
  });
});
