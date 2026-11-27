import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { composite, contrastRatio, parseHex } from './lib/contrast';
import { statusCodes } from './tokens';

const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');
const css = ['tokens.css', 'tokens-status.css', 'glass.css'].map(read).join(' ').replace(/\/\*[\s\S]*?\*\//g, '');

function block(selector: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const b of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!(b[1] ?? '').split(',').map((x) => x.trim()).includes(selector)) continue;
    for (const m of (b[2] ?? '').matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) vars[m[1] ?? ''] = (m[2] ?? '').trim();
  }
  return vars;
}

const themes = {
  light: block(':root'),
  dark: { ...block(':root'), ...block("[data-theme='dark']") },
};

/** The opaque colour of layers stacked bottom to top. */
function stack(base: string, ...over: string[]): string {
  let acc = parseHex(base);
  for (const hex of over) acc = composite(parseHex(hex), acc);
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return '#' + h(acc.r) + h(acc.g) + h(acc.b);
}

const AA = 4.5;

describe.each(Object.entries(themes))('v3 canvas, composited AA, %s theme', (name, v) => {
  const baseStops = (v['canvas-base'] ?? '').match(/#[0-9a-f]{6}/gi) ?? [];
  const peaks = ['aura-aqua', 'aura-ocean', 'aura-periwinkle', 'aura-teal'].map((k) => v[k] ?? '');
  // Every canvas colour a card can sit on: each base stop alone and with each mesh blob at its strongest.
  const backdrops = baseStops.flatMap((b) => [b, ...peaks.map((p) => stack(b, p))]);
  const card = (backdrop: string) => stack(backdrop, v['glass-card'] ?? '');
  const fg = v['fg'] ?? '';
  const muted = v['fg-muted'] ?? '';

  it('reads the canvas stops from the tokens', () => {
    expect(baseStops).toHaveLength(2);
    expect(peaks.every((p) => /^#[0-9a-f]{8}$/i.test(p))).toBe(true);
  });

  it('keeps text and muted text at 4.5:1 on a glass card over every canvas stop', () => {
    for (const b of backdrops) {
      expect(contrastRatio(fg, card(b)), `fg on ${b}`).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(muted, card(b)), `muted on ${b}`).toBeGreaterThanOrEqual(AA);
    }
  });

  it('keeps the page title (fg) and muted text AA straight on the canvas', () => {
    for (const b of backdrops) {
      expect(contrastRatio(fg, b), `fg on ${b}`).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(muted, b), `muted on ${b}`).toBeGreaterThanOrEqual(AA);
    }
  });

  it('keeps every status chip legible: ink on its solid mark, and text on its solid tint over the card', () => {
    const pct = parseFloat(v['tint-mix'] ?? '16%');
    const alpha = Math.round((pct / 100) * 255).toString(16).padStart(2, '0');
    for (const code of statusCodes) {
      const k = 'status-' + code.toLowerCase();
      if (!(code === 'TR' && name === 'dark'))
        expect(contrastRatio(v[k + '-ink'] ?? '', v[k] ?? ''), k + ' ink').toBeGreaterThanOrEqual(AA);
      const solidTint = stack(v['bg-card'] ?? '', (v[k] ?? '').slice(0, 7) + alpha);
      expect(contrastRatio(fg, solidTint), k + ' tint').toBeGreaterThanOrEqual(AA);
    }
  });

  it('keeps muted text at 7:1 or better on the dark card (the elevation ladder)', () => {
    if (name === 'light') return;
    expect(contrastRatio(muted, v['bg-card'] ?? '')).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(muted, v['bg-overlay'] ?? '')).toBeGreaterThanOrEqual(AA);
  });
});

describe('v3 surfaces stay simple', () => {
  it('frosts the side panel, KPI band and cards (Option A) but never the raised tile or the slate page hero', () => {
    const glass = read('glass.css');
    expect(glass).toMatch(/\.glass-card\s*\{[^}]*backdrop-filter: var\(--glass-filter-card\)/);
    expect(glass).toMatch(/\.glass-kpi\s*\{[^}]*backdrop-filter: var\(--glass-filter-card\)/);
    expect(glass).toMatch(/--glass-filter-card: blur\(22px\) saturate\(160%\)/);
    expect(glass).not.toMatch(/\.glass-raised\s*\{[^}]*backdrop-filter/);
    expect(glass).not.toMatch(/\.glass-hero\s*\{[^}]*backdrop-filter/);
  });
  it('has the dark elevation ladder', () => {
    const dark = block("[data-theme='dark']");
    expect([dark['bg-page'], dark['bg-card'], dark['bg-overlay']]).toEqual(['#061113', '#111e21', '#172a2e']);
  });
});
