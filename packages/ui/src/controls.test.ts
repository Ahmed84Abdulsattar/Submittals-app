import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './lib/contrast';

/** D51: dropdowns, date pickers and option lists are readable in both themes. */
const read = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = read('tokens.css');
const glass = read('glass.css');
const controls = read('controls.css');

/** The declarations of the first block whose selector list is exactly `selector`. */
function block(css: string, selector: string): string {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (m[1] ?? '').split(',').map((s) => s.trim());
    if (selectors.length === 1 && selectors[0] === selector) return m[2] ?? '';
  }
  return '';
}

function vars(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block(css, selector).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) out[m[1] ?? ''] = (m[2] ?? '').trim();
  return out;
}

const themes = {
  light: { ...vars(tokens, ':root'), ...vars(glass, ':root') },
  dark: {
    ...vars(tokens, ':root'),
    ...vars(glass, ':root'),
    ...vars(tokens, "[data-theme='dark']"),
    ...vars(glass, "[data-theme='dark']"),
  },
};

const hex = (theme: Record<string, string>, name: string) => {
  const value = theme[name];
  if (!value?.startsWith('#')) throw new Error(`--${name} is not a hex colour: ${value}`);
  return value;
};

describe('color-scheme per theme (D51)', () => {
  it('declares light on the light root and dark on the dark root, so native popups follow the theme', () => {
    expect(block(tokens, ':root')).toMatch(/color-scheme:\s*light;/);
    expect(block(tokens, "[data-theme='dark']")).toMatch(/color-scheme:\s*dark;/);
  });

  it('loads the control rules from tokens.css (the one stylesheet the app imports)', () => {
    expect(tokens).toMatch(/@import '\.\/controls\.css';/);
  });
});

describe('native select options (D51)', () => {
  it('paint options on the solid overlay surface in the theme text colour', () => {
    const options = controls.match(/select option,\s*select optgroup\s*\{([^}]*)\}/)?.[1];
    expect(options).toMatch(/background-color:\s*var\(--bg-overlay\);/);
    expect(options).toMatch(/color:\s*var\(--fg\);/);
    expect(block(controls, 'select option:checked')).toMatch(/color-mix\(in srgb, var\(--primary\) 24%, var\(--bg-overlay\)\)/);
  });

  it.each(['light', 'dark'] as const)('options pass AA in %s (the overlay is solid, never translucent)', (name) => {
    const t = themes[name];
    expect(hex(t, 'bg-overlay')).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrastRatio(hex(t, 'fg'), hex(t, 'bg-overlay'))).toBeGreaterThanOrEqual(4.5);
    // :checked = primary at 24 % over the overlay (alpha 0x3d = 24 %).
    const checked = contrastRatio(hex(t, 'fg'), `${hex(t, 'primary')}3d`, hex(t, 'bg-overlay'));
    expect(checked).toBeGreaterThanOrEqual(4.5);
  });

  it('documents the bug: the translucent dark field fill composited on white is unreadable with the light dark-theme text', () => {
    const t = themes.dark;
    expect(contrastRatio(hex(t, 'fg'), hex(t, 'field-fill'), '#ffffff')).toBeLessThan(1.5);
  });
});
