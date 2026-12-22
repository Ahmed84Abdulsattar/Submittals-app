import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { composite, contrastRatio, parseHex } from './lib/contrast';

/*
 * D43: the thumbnail code sits on the deep-ocean tile, checked on both ends of it. Over a photo lie the focal handle
 * and the hero's caption and controls, each on its own slate plate: the worst case is a pure white photo.
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');
const css = ['project-photo.css', 'project-thumb-field.css', 'project-hero.css']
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

describe('D43 project photo colours, AA', () => {
  it('keeps the focal handle legible', () => {
    expect(
      contrastRatio(v('photo-fg'), stack(WHITE_PHOTO, v('photo-tile-label'))),
    ).toBeGreaterThanOrEqual(AA);
  });

  it('keeps the thumbnail code readable on the fallback tile', () => {
    expect(contrastRatio(v('photo-fg'), v('photo-deep'))).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(v('photo-fg'), v('photo-deep-end'))).toBeGreaterThanOrEqual(AA);
  });

  it('keeps the hero caption readable on any photo: white, the muted line and the aqua code on the slate plate', () => {
    for (const photo of [WHITE_PHOTO, '#9ef3ee', '#122023']) {
      const plate = stack(photo, v('photo-plate'));
      expect(contrastRatio(v('photo-fg'), plate), `name on ${photo}`).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(stack(plate, v('photo-fg-muted')), plate), `open on ${photo}`).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(v('photo-accent'), plate), `code on ${photo}`).toBeGreaterThanOrEqual(AA);
      // A hovered control lightens the plate; its icon and the dots still stand out (3:1, non-text).
      const hovered = stack(plate, v('photo-hover'));
      expect(contrastRatio(v('photo-fg'), hovered), `icon on ${photo}`).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(stack(plate, v('photo-fg-muted')), plate), `dot on ${photo}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('puts the hero text on the plate, never on the bare photo, and keeps the same text on the fallback', () => {
    expect(css).toMatch(/\.ui-photo-hero-caption \{[^}]*background: var\(--photo-plate\)/);
    expect(css).toMatch(/\.ui-carousel-controls \{[^}]*background: var\(--photo-plate\)/);
    expect(contrastRatio(v('photo-fg'), stack(v('photo-deep'), v('photo-plate')))).toBeGreaterThanOrEqual(AA);
  });

  it('never zooms or blurs the hero photo', () => {
    expect(css).not.toMatch(/kenburns|backdrop-filter|filter: blur/);
  });

  it('adds no new colour: every hex is slate, the dark rail, aqua or white', () => {
    const allowed = new Set(['122023', '0e1a1c', '9ef3ee', 'ffffff']);
    const hexes = [...css.matchAll(/#([0-9a-f]{6})(?:[0-9a-f]{2})?\b/gi)].map((m) =>
      (m[1] ?? '').toLowerCase(),
    );
    expect(hexes.length).toBeGreaterThan(0);
    expect(hexes.filter((h) => !allowed.has(h))).toEqual([]);
  });
});
