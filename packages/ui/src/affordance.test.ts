import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { Button } from './components/button/button';
import { inlineLinkClass, linkClass } from './components/button/text-link';

const source = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');
const css = source('tokens.css');
const interaction = source('interaction.css');
const motionCss = source('tokens-motion.css');

/** D36: each interactive component and the shared class it must use. */
const USERS: Record<string, string> = {
  'components/button/button.tsx': 'ui-press',
  'components/button/icon-button.tsx': 'ui-press ui-pop',
  'components/button/text-link.tsx': 'ui-press ui-action',
  'components/sidebar/sidebar-item.tsx': 'ui-tint',
  'components/tabs/tabs.tsx': 'ui-tint',
  'components/segmented-control/segmented-control.tsx': 'ui-press',
  'components/combobox/combobox.tsx': 'ui-nudge-host',
  'components/multi-pick/multi-pick.tsx': 'ui-press ui-pop',
  'components/field/field.tsx': 'ui-tint',
  'components/checkbox-group/checkbox-group.tsx': 'ui-tint',
  'components/filters/filter-parts.tsx': 'ui-press ui-pop',
  'components/status-key/status-key.tsx': 'ui-press',
  'components/status-chip/status-chip.tsx': 'ui-press ui-pop',
  'components/disclosure/disclosure.tsx': 'ui-press',
  'components/data-table/header-cell.tsx': 'ui-press',
  'components/data-table/body-row.tsx': 'ui-tint',
  'components/overlay/dialog-surface.tsx': 'ui-press ui-pop',
  'components/toast/toast-item.tsx': 'ui-press ui-pop',
  'charts/chart-container.tsx': 'ui-press',
};

describe('D28 base cursor rule', () => {
  it('gives every interactive selector the pointer inside @layer base', () => {
    const base = css.slice(css.indexOf('@layer base'));
    for (const sel of ["button:not(:disabled)", 'a[href]', 'summary', 'label[for]', "[role='tab']", "[role='menuitem']", "[role='option']", "[role='switch']", "input[type='checkbox']", "input[type='file']", '[data-clickable]'])
      expect(base).toContain(sel);
    expect(base).toMatch(/cursor:\s*pointer/);
  });
  it('shows not-allowed for disabled and aria-disabled', () => {
    expect(css).toMatch(/\[aria-disabled='true'\][^}]*\{[^}]*cursor:\s*not-allowed/s);
  });
});

describe('page title', () => {
  it('has a title class pinned to the page size token at weight 600', () => {
    expect(css).toMatch(/\.ui-page-title\s*\{[^}]*font-size:\s*var\(--text-page[^}]*font-weight:\s*600/s);
  });
});

describe('D36 action links look like buttons', () => {
  it('makes linkClass a tertiary button (8 px radius) with the chevron class', () => {
    render(createElement('a', { href: '/files', className: linkClass }, 'All files'));
    const link = screen.getByRole('link', { name: 'All files' });
    expect(link).toHaveClass('ui-action', 'ui-press', 'rounded-md', 'bg-tint', 'border-edge-tint');
    expect(link).not.toHaveClass('rounded-full', 'ui-raise');
    expect(link).toHaveClass('min-h-9', 'text-sm', 'font-semibold', 'no-underline');
    expect(link).not.toHaveClass('underline');
  });
  it('keeps the underline only for a link in running text', () => {
    render(createElement('a', { href: '/x', className: inlineLinkClass }, 'the file'));
    const link = screen.getByRole('link', { name: 'the file' });
    expect(link).toHaveClass('underline', 'ui-tint');
    expect(link).not.toHaveClass('ui-action');
    expect(linkClass.split(' ')).not.toContain('underline');
    expect(inlineLinkClass.split(' ')).toContain('underline');
  });
  it('draws the action chevron in CSS so a router Link with only linkClass gets it', () => {
    expect(interaction).toMatch(/\.ui-action::before\s*\{[^}]*order:\s*1[^}]*mask:/s);
  });
  it('gives the tertiary Button the same edge and weight as the action link', () => {
    render(createElement(Button, { variant: 'tertiary' }, 'Open register'));
    expect(screen.getByRole('button', { name: 'Open register' })).toHaveClass('border-edge-tint', 'font-semibold', 'ui-press', 'rounded-md');
  });
});

describe('D36 hover and press motion', () => {
  it('is one shared layer imported by the tokens', () => {
    expect(css).toContain("@import './interaction.css';");
    expect(motionCss).toMatch(/--motion-hover:\s*120ms/);
    expect(interaction).toMatch(/\.ui-press,\s*\.ui-tint\s*\{[^}]*transition-duration:\s*var\(--dur-hover-out\)[^}]*var\(--ease-out-quart\)/s);
    expect(interaction).toMatch(/:is\(\.ui-press, \.ui-tint\):hover\s*\{\s*transition-duration:\s*var\(--dur-hover-in\)/);
  });
  it('only animates transform, opacity, colour, fill and shadow', () => {
    const props = /\.ui-press,\s*\.ui-tint\s*\{[^}]*transition-property:([^;]*);/s.exec(interaction)?.[1] ?? '';
    const allowed = ['color', 'background-color', 'border-color', 'text-decoration-color', 'box-shadow', 'opacity', 'translate', 'scale', 'outline-color', 'outline-offset'];
    expect(props.split(',').map((p) => p.trim())).toEqual(allowed);
  });
  it('presses to 0.98 and never moves at rest', () => {
    expect(interaction).toMatch(/--press-scale:\s*0\.98/);
    expect(interaction).toMatch(/\.ui-press:not\(:disabled, \[aria-disabled='true'\]\):active\s*\{[^}]*scale:\s*var\(--press-scale\)/s);
    expect(interaction).not.toMatch(/\.ui-(press|raise|pop|tint)\s*\{[^}]*[;{]\s*(translate|scale|transform):/s);
  });
  it('never lifts, glows or nudges on hover: the icon-button tint fades in on fine pointers only', () => {
    const fine = interaction.slice(interaction.indexOf('@media (hover: hover) and (pointer: fine)'));
    expect(interaction).not.toMatch(/\.ui-raise/);
    expect(interaction).not.toMatch(/--hover-glow/);
    expect(interaction).not.toMatch(/--raise/);
    expect(interaction).toMatch(/--nudge:\s*0px/);
    expect(fine).toMatch(/\.ui-pop:not\(:disabled, \[aria-disabled='true'\]\):hover::after\s*\{\s*opacity: 1;\s*scale: 1;/);
    expect(interaction).toMatch(/\.ui-pop\s*\{\s*--press-scale: 0\.98;/);
  });
  it('keeps the colour change and drops every movement with reduced motion', () => {
    const reduced = interaction.slice(interaction.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/transition-property:\s*color, background-color[^;]*box-shadow, opacity;/);
    expect(reduced).not.toMatch(/transition-property:[^;]*(translate|scale)/);
    expect(reduced).toMatch(/translate:\s*none !important;\s*scale:\s*none !important/);
  });
  it('changes a text field’s text and fill at once, so a field turning on never shows faint text', () => {
    const field = /:is\(input, textarea, select\)\.ui-field\.ui-tint\s*\{\s*transition-property:([^;]*);/g;
    const [normal, reduced] = [...interaction.matchAll(field)].map((m) => (m[1] ?? '').split(',').map((p) => p.trim()));
    expect(normal).toEqual(['border-color', 'box-shadow', 'outline-color', 'outline-offset']);
    expect(reduced).toEqual(['border-color', 'box-shadow']);
    expect(interaction.indexOf('@media (prefers-reduced-motion: reduce)')).toBeLessThan(interaction.lastIndexOf(':is(input, textarea, select).ui-field'));
  });
  it('is used by every interactive component', () => {
    for (const [file, cls] of Object.entries(USERS)) expect(source(file), file).toContain(cls);
  });
  it('lands the focus ring from a 6 px transparent ring in 160 ms, instant with reduced motion', () => {
    expect(interaction).toMatch(/:where\(\.ui-press, \.ui-tint\)\s*\{\s*outline: 2px solid transparent;\s*outline-offset: 6px;/);
    expect(interaction).toMatch(/:is\(\.ui-press, \.ui-tint\):focus-visible\s*\{\s*transition-duration: var\(--dur-release\)/);
    const reduced = interaction.slice(interaction.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/:where\(\.ui-press, \.ui-tint\)\s*\{\s*outline-offset: 2px;/);
  });
  it('has nothing that follows the pointer', () => {
    expect(interaction).not.toMatch(/ui-magnet/);
    render(createElement(Button, null, 'Upload Excel'));
    expect(screen.getByRole('button', { name: 'Upload Excel' }).className).not.toMatch(/magnet|raise/);
  });
  it('shows the pointer on a label that wraps a checkbox', () => {
    expect(css).toContain('label:has(> input:not(:disabled))');
  });
  it('draws the Chart | Table toggle with the segmented control’s square track and segments, never a pill', () => {
    const toggle = source('charts/chart-container.tsx');
    expect(toggle).not.toContain('rounded-full');
    expect(toggle).toContain('rounded-md bg-tint p-0.5');
  });
});
