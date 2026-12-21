import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BRAND, STATUS_PALETTE, blend, statusTint } from './palette';

const UI_TOKENS = fileURLToPath(new URL('../../../ui/src/tokens.ts', import.meta.url));

/** `statusPalette.light` as written in packages/ui/src/tokens.ts. */
function uiLightPalette(): Record<string, { mark: string; ink: string; edge: string }> {
  const source = readFileSync(UI_TOKENS, 'utf8');
  const light = /statusPalette[^=]*=\s*\{\s*light:\s*\{([\s\S]*?)\n\s*\},/.exec(source)?.[1] ?? '';
  const entries = [...light.matchAll(/(\w+):\s*\{\s*mark:\s*'(#\w+)',\s*ink:\s*'(#\w+)',\s*edge:\s*'(#\w+)'\s*\}/g)];
  return Object.fromEntries(entries.map(([, code, mark, ink, edge]) => [code, { mark, ink, edge }]));
}

/** WCAG relative luminance and contrast of two #RRGGBB colours. */
const luminance = (hex: string): number => {
  const [r, g, b] = [0, 1, 2].map((i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

describe('export palette', () => {
  it('mirrors the light status palette of packages/ui exactly', () => {
    const ui = uiLightPalette();
    expect(Object.keys(ui).sort()).toEqual(Object.keys(STATUS_PALETTE).sort());
    expect(ui).toEqual(STATUS_PALETTE);
  });

  it('keeps slate text on every status tint and the corrected / zebra fills at AA contrast', () => {
    for (const code of Object.keys(STATUS_PALETTE)) {
      const tint = statusTint(code);
      expect(tint).not.toBeNull();
      expect(contrast(BRAND.slate, tint ?? '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    }
    for (const fill of [BRAND.cream, BRAND.surface]) expect(contrast(BRAND.slate, fill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(BRAND.white, BRAND.slate)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(blend(BRAND.slate, 0.7), BRAND.white)).toBeGreaterThanOrEqual(4.5);
  });

  it('tints only status letters', () => {
    expect(statusTint(' b ')).toBe(statusTint('B'));
    expect([statusTint('XX'), statusTint(''), statusTint(3)]).toEqual([null, null, null]);
    expect(blend('#000000', 0.5)).toBe('#808080');
  });
});
