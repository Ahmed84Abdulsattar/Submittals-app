import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { composite, contrastRatio, parseHex } from './lib/contrast';
import { chartColors, colors, statusCodes, statusPalette, type StatusCode } from './tokens';

const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8');
const files = ['tokens.css', 'tokens-status.css', 'tokens-motion.css', 'glass.css'].map(read);
const css = files.join('\n');

/** Merges every `--name: value;` of every block whose selector list contains `selector`, across the token files. */
function readBlock(selector: string): Record<string, string> {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const vars: Record<string, string> = {};
  for (const block of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (block[1] ?? '').split(',').map((s) => s.trim());
    if (!selectors.includes(selector)) continue;
    for (const m of (block[2] ?? '').matchAll(/--([a-z0-9-]+):\s*([^;]+);/g))
      vars[m[1] ?? ''] = (m[2] ?? '').trim();
  }
  return vars;
}

const themes = {
  light: readBlock(':root'),
  // Dark only overrides what changes; the rest (hero tokens, status marks of other themes) comes from :root.
  dark: { ...readBlock(':root'), ...readBlock("[data-theme='dark']") },
};

/** [foreground, background, minimum ratio]. 4.5 for text, 3 for UI components and focus rings. */
type Pair = [string, string, number];
const TEXT = 4.5;
const UI = 3;
const textPairs: Pair[] = [
  ['fg', 'bg-page', TEXT],
  ['fg', 'bg-card', TEXT],
  ['fg', 'bg-overlay', TEXT],
  ['fg-muted', 'bg-page', TEXT],
  ['fg-muted', 'bg-card', TEXT],
  ['fg-muted', 'bg-overlay', TEXT],
  ['fg', 'bg-selected', TEXT],
  ['fg', 'bg-hover', TEXT],
  ['fg-muted', 'bg-subtle', TEXT],
  // Surfaces the v2 components really draw on (table headers, placeholders, chips, tooltips, glass cards, hover states).
  ['fg', 'glass-card', TEXT],
  ['fg-muted', 'glass-card', TEXT],
  ['fg', 'glass-overlay', TEXT],
  ['fg-muted', 'glass-overlay', TEXT],
  ['fg', 'glass-tooltip', TEXT],
  ['fg-muted', 'glass-tooltip', TEXT],
  ['fg', 'glass-sticky', TEXT],
  ['fg-muted', 'glass-sticky', TEXT],
  ['fg', 'field-fill', TEXT],
  ['fg-muted', 'field-fill', TEXT], // placeholder text
  ['fg-muted', 'bg-selected', TEXT],
  ['fg', 'bg-tint', TEXT],
  ['fg-muted', 'bg-tint', TEXT],
  ['fg', 'bg-tint-hover', TEXT],
  ['fg', 'bg-tint-press', TEXT],
  ['fg-muted', 'bg-hover', TEXT],
  // D54 muted zero (fg-zero): AA on every surface a count can sit on.
  ...['bg-page', 'bg-card', 'bg-overlay', 'glass-card', 'glass-sticky', 'glass-overlay', 'bg-hover', 'bg-selected']
    .map((bg): Pair => ['fg-zero', bg, TEXT]),
  ['underline', 'bg-card', UI],
  ['control-border', 'field-fill', UI],
  // WCAG 1.4.11: the input / select / date boundary against every surface it sits on, at rest and on hover.
  ['field-edge', 'bg-card', UI],
  ['field-edge', 'bg-page', UI],
  ['field-edge', 'glass-card', UI],
  ['field-edge', 'glass-overlay', UI],
  ['field-edge-hover', 'bg-card', UI],
  ['on-primary', 'primary', TEXT],
  ['primary-hover-fg', 'primary', TEXT],
  ['fg', 'status-neutral-bg', TEXT],
  ['fg-muted', 'status-neutral-bg', TEXT],
  ['control-border', 'bg-card', UI],
  ['control-border', 'bg-page', UI],
  ['focus', 'bg-card', UI],
  ['focus', 'bg-page', UI],
  // The slate surfaces that stay dark in both themes (sidebar rail, hero panel, hero tiles).
  ['hero-fg', 'bg-rail', TEXT],
  ['hero-fg-muted', 'bg-rail', TEXT],
  ['hero-fg', 'bg-hero', TEXT],
  ['hero-fg-muted', 'bg-hero', TEXT],
  ['hero-fg', 'bg-hero-tile', TEXT],
  ['hero-fg-muted', 'bg-hero-tile', TEXT],
];

/** Per status letter: ink on the mark, text on the tint, and the edge ring on the card. */
function statusPairs(theme: 'light' | 'dark'): Pair[] {
  return statusCodes.flatMap((code): Pair[] => {
    const k = `status-${code.toLowerCase()}`;
    const pairs: Pair[] = [
      ['fg', `${k}-tint`, TEXT],
      [`${k}-edge`, 'bg-card', UI],
    ];
    // Terminated is always an outline chip (its grey mark cannot carry a 4.5:1 letter in dark), so no ink pair there.
    if (!(code === 'TR' && theme === 'dark')) pairs.push([`${k}-ink`, k, TEXT]);
    return pairs;
  });
}

/** Resolves `color-mix(in srgb, #hex N%, var(--bg-card))` (the solid tints) to the opaque colour it computes to. */
function resolveMix(value: string, theme: Record<string, string>): string {
  const m = /^color-mix\(in srgb, (#[0-9a-f]{6}|var\(--[a-z-]+\)) (\d+%|var\(--tint-mix\)), var\(--bg-card\)\)$/.exec(value);
  if (!m) return value;
  const ref = /^var\(--([a-z-]+)\)$/.exec(m[1] ?? '');
  const mark = ref ? (theme[ref[1] ?? ''] ?? '') : (m[1] ?? '');
  const pct = parseFloat(m[2]?.startsWith('var') ? (theme['tint-mix'] ?? '16%') : (m[2] ?? '0'));
  const alpha = Math.round((pct / 100) * 255).toString(16).padStart(2, '0');
  return layer(theme['bg-card'] ?? '#ffffff', mark.slice(0, 7) + alpha);
}

function ratio(theme: Record<string, string>, fg: string, bg: string): number {
  const surface = theme['bg-card'] ?? '#ffffff';
  const back = resolveMix(theme[bg] ?? bg, theme);
  const front = theme[fg] ?? fg;
  // Translucent backgrounds sit on the card (or page) surface of the same theme.
  const under = bg === 'bg-page' ? (theme['bg-page'] ?? surface) : surface;
  return contrastRatio(front, back, under);
}

describe.each(Object.entries(themes))('WCAG AA contrast, %s theme', (name, theme) => {
  const all = [...textPairs, ...statusPairs(name as 'light' | 'dark')];
  it.each(all)('%s on %s is at least %s:1', (fg, bg, min) => {
    expect(ratio(theme, fg, bg)).toBeGreaterThanOrEqual(min);
  });
});

describe('status palette v2', () => {
  const light = readBlock(':root');
  const dark = readBlock("[data-theme='dark']");
  const onDark = readBlock('.ui-on-dark');

  it.each(statusCodes)('mirrors tokens.ts for %s in both themes', (code: StatusCode) => {
    const k = `status-${code.toLowerCase()}`;
    for (const [theme, vars] of [
      ['light', light],
      ['dark', dark],
    ] as const) {
      const swatch = statusPalette[theme][code];
      expect(vars[k]?.toLowerCase(), `${theme} ${code} mark`).toBe(swatch.mark.toLowerCase());
      expect(vars[`${k}-ink`]?.toLowerCase(), `${theme} ${code} ink`).toBe(
        swatch.ink.toLowerCase(),
      );
      expect(vars[`${k}-edge`]?.toLowerCase(), `${theme} ${code} edge`).toBe(
        swatch.edge.toLowerCase(),
      );
    }
  });

  it('uses the approved v2 marks', () => {
    expect(
      Object.fromEntries(statusCodes.map((c) => [c, statusPalette.light[c].mark])),
    ).toMatchObject({
      A: '#2A9A82',
      B: '#85E9B6',
      C: '#CB4644',
      D: '#8E0D39',
      E: '#6E67BD',
      UR: '#005381',
      NS: '#C6A758',
    });
  });

  it('re-scopes the dark values to anything marked .ui-on-dark (slate hero and rail in both themes)', () => {
    for (const code of statusCodes) {
      for (const suffix of ['', '-ink', '-edge', '-tint']) {
        const key = 'status-' + code.toLowerCase() + suffix;
        expect(onDark[key], key).toBe(dark[key]);
      }
    }
  });

  it('tints at 16 % in the light theme and 24 % in the dark theme', () => {
    expect(light['status-a-tint']).toMatch(/29$/);
    expect(dark['status-a-tint']).toMatch(/3d$/);
  });
});

/** Composites hex layers bottom to top into one opaque colour. */
function layer(base: string, ...over: string[]): string {
  let acc = parseHex(base);
  for (const hex of over) acc = composite(parseHex(hex), acc);
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return '#' + h(acc.r) + h(acc.g) + h(acc.b);
}

/** Weakest text styles: slate 70 % on light glass, white 72 % on smoked glass. */
const SLATE_70 = '#0d2a33cc';
const WHITE_72 = '#d0e4e3';

describe.each(['light', 'dark'] as const)(
  'glass materials, %s theme (v2.1 section 9.3)',
  (name) => {
    const v = themes[name];
    const page = v['bg-page'] ?? '#ffffff';
    const aqua = v['aura-aqua'] ?? '';
    const sky = v['aura-ocean'] ?? '';
    const auraPeak = layer(page, aqua);
    const auraSky = layer(page, sky);
    const text = name === 'light' ? SLATE_70 : WHITE_72;
    const AA = 4.5;

    it('chrome keeps white 72 % above 4.5:1 on the worst backdrop (white page, or the card in dark)', () => {
      const backdrop = name === 'light' ? '#ffffff' : (v['bg-card'] ?? page);
      expect(
        contrastRatio(WHITE_72, layer(backdrop, v['glass-chrome'] ?? '')),
      ).toBeGreaterThanOrEqual(AA);
    });

    it('chrome and hero are at least 90 % slate, so they read as brand slate (D2), with white 72 % near 7:1', () => {
      for (const key of ['glass-chrome', 'glass-hero']) {
        expect(parseHex(v[key] ?? '#000000').a, key).toBeGreaterThanOrEqual(0.9);
      }
      const worst = name === 'light' ? '#ffffff' : (v['bg-card'] ?? page);
      expect(contrastRatio(WHITE_72, layer(worst, v['glass-chrome'] ?? ''))).toBeGreaterThanOrEqual(
        6.5,
      );
    });

    it('hero and its plate keep white 72 % above 4.5:1 on the aura peak', () => {
      const hero = layer(auraPeak, v['glass-hero'] ?? '');
      expect(
        contrastRatio(WHITE_72, layer(hero, v['glass-hero-tile'] ?? '')),
      ).toBeGreaterThanOrEqual(AA);
      expect(
        contrastRatio('#ffffff', layer(hero, v['glass-hero-tile'] ?? '')),
      ).toBeGreaterThanOrEqual(7);
    });

    it('overlay keeps its weakest text above 4.5:1 over slate, crimson and mint content', () => {
      const fill = v['glass-overlay'] ?? '';
      const backdrops =
        name === 'light' ? ['#122023', '#8e0d39', '#005381'] : ['#85e9b6', '#93f7c3', '#ffffff'];
      for (const b of backdrops)
        expect(contrastRatio(text, layer(b, fill)), b).toBeGreaterThanOrEqual(AA);
    });

    it('tooltip keeps small text above 4.5:1 on the same backdrops', () => {
      const fill = v['glass-tooltip'] ?? '';
      const backdrops = name === 'light' ? ['#122023', '#8e0d39'] : ['#85e9b6', '#ffffff'];
      for (const b of backdrops)
        expect(contrastRatio(text, layer(b, fill)), b).toBeGreaterThanOrEqual(AA);
    });

    it('sticky filter bar keeps its weakest text above 4.5:1 over the slate hero (white in dark)', () => {
      const backdrop = name === 'light' ? '#122023' : '#ffffff';
      expect(contrastRatio(text, layer(backdrop, v['glass-sticky'] ?? ''))).toBeGreaterThanOrEqual(
        AA,
      );
    });

    it('card keeps its weakest text above 4.5:1 on the aura peaks', () => {
      for (const b of [auraPeak, auraSky]) {
        expect(contrastRatio(text, layer(b, v['glass-card'] ?? ''))).toBeGreaterThanOrEqual(AA);
      }
    });

    it('status marks stay at 3:1 or better on the card composite (B and NS keep their edge ring)', () => {
      const card = layer(auraPeak, v['glass-card'] ?? '');
      for (const code of ['a', 'c', 'd', 'e', 'ur']) {
        const mark = v['status-' + code] ?? '';
        if (name === 'dark' && (code === 'd' || code === 'e')) continue; // dark D and E rely on their lighter edge ring, checked below
        expect(contrastRatio(mark, card), code).toBeGreaterThanOrEqual(3);
      }
      for (const code of ['b', 'ns', 'd', 'e']) {
        expect(
          contrastRatio(v['status-' + code + '-edge'] ?? '', card),
          code,
        ).toBeGreaterThanOrEqual(3);
      }
    });
  },
);

describe('glass fallbacks and limits', () => {
  const fallback = read('glass-fallback.css');
  it('has an opaque fallback for no backdrop-filter, reduced transparency, forced colors and .ui-no-glass', () => {
    expect(fallback).toContain('@supports not ((backdrop-filter: blur(1px))');
    expect(fallback).toContain('@media (prefers-reduced-transparency: reduce)');
    expect(fallback).toContain('@media (forced-colors: active)');
    expect(fallback).toContain('.ui-no-glass');
    for (const m of ['chrome', 'hero', 'overlay', 'tooltip', 'sticky', 'card'])
      expect(fallback).toContain('--glass-' + m + ': var(--solid-' + m + ')');
  });

  it('keeps blur radius at or below 40 px and gives content glass none', () => {
    const glass = read('glass.css');
    const radii = [...glass.matchAll(/blur\((\d+)px\)/g)].map((m) => Number(m[1]));
    expect(Math.max(...radii)).toBeLessThanOrEqual(40);
    // Option A frosts cards on purpose (22 px, saturate 160 %); the fallbacks switch the filter off.
    expect(glass).toMatch(/\.glass-card\s*\{[^}]*backdrop-filter: var\(--glass-filter-card\)/);
    expect(read('glass-fallback.css')).toContain('--glass-filter-card: none');
  });

  it('never animates backdrop-filter', () => {
    expect(css).not.toMatch(/transition[^;]*backdrop-filter/);
  });
});

describe('hero glass', () => {
  it('keeps white text above 11:1 on the worst case of the static sheen (+6 % white)', () => {
    expect(contrastRatio('#ffffff', '#2a3b3f')).toBeGreaterThanOrEqual(11);
    expect(contrastRatio('#ffffffb8', '#2a3b3f')).toBeGreaterThanOrEqual(6);
  });

  it('keeps text above AAA (7:1) while the pointer glare is on', () => {
    // #1b2d31 + 6 % white sheen + 12 % aqua glare, worst case under text.
    expect(contrastRatio('#ffffff', '#385154')).toBeGreaterThanOrEqual(7);
  });
});

describe('brand constants', () => {
  it('keeps white, slate and aqua legible on slate / white', () => {
    expect(contrastRatio(colors.white, colors.slate)).toBeGreaterThan(15);
    expect(contrastRatio(colors.aqua, colors.slate)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(colors.slate, colors.white)).toBeGreaterThan(15);
  });

  it('documents that aqua is never usable as text or an outline on white', () => {
    expect(contrastRatio(colors.aqua, colors.white)).toBeLessThan(UI);
  });

  it('draws the dark-surface focus ring in aqua on slate', () => {
    expect(contrastRatio(colors.aqua, colors.slate)).toBeGreaterThanOrEqual(UI);
  });

  it('mirrors tokens.css in tokens.ts', () => {
    const source = read('tokens.css').slice(0, read('tokens.css').indexOf('/* Light theme'));
    const hexOf = (name: string) =>
      new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(source)?.[1];
    for (const [key, hex] of Object.entries({ ...colors, ...chartColors })) {
      if (hex.length !== 7) continue;
      const cssName = key in chartColors ? `chart-${key}` : key;
      expect(hexOf(cssName)?.toLowerCase(), key).toBe(hex.toLowerCase());
    }
  });

  it('uses only brand weights', () => {
    const weights = [...css.matchAll(/--font-weight-[a-z]+:\s*(\d+)/g)].map((m) => Number(m[1]));
    expect(Math.max(...weights)).toBe(600);
    expect(Math.min(...weights)).toBe(300);
  });
});
