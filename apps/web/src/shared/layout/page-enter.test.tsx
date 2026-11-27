import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resetEntranceHistory } from '@innovo/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageEnter, entranceKeyOf } from './page-enter';

let path = '/a';
vi.mock('next/navigation', () => ({ usePathname: () => path }));

beforeEach(() => resetEntranceHistory());
afterEach(cleanup);

const css = readFileSync(join(__dirname, '../../app/globals.css'), 'utf8');
const stage = () => document.querySelector('.page-enter') as HTMLElement;

describe('PageEnter', () => {
  it('remounts per pathname and keeps the page on a re-render', () => {
    path = '/a';
    const { rerender } = render(<PageEnter><h1>Page</h1></PageEnter>);
    const first = stage();
    rerender(<PageEnter><h1>Page</h1></PageEnter>);
    expect(stage()).toBe(first);
    path = '/b';
    rerender(<PageEnter><h1>Page</h1></PageEnter>);
    expect(stage()).not.toBe(first);
  });

  it('keeps one page for every project dashboard (a project switch is not a route change, D55)', () => {
    path = '/projects/i128';
    const { rerender } = render(<PageEnter><h1>Tower</h1></PageEnter>);
    const first = stage();
    path = '/projects/i125';
    rerender(<PageEnter><h1>Marina</h1></PageEnter>);
    expect(stage()).toBe(first);
    path = '/projects/i125/settings';
    rerender(<PageEnter><h1>Settings</h1></PageEnter>);
    expect(stage()).not.toBe(first);
    expect(entranceKeyOf('/projects/i125/')).toBe('/projects/[projectCode]');
    expect(entranceKeyOf('/submittals')).toBe('/submittals');
  });

  it('plays the full entrance first, and the fast fade on a return within 30 s', () => {
    path = '/a';
    const { rerender } = render(<PageEnter><h1>A</h1></PageEnter>);
    expect(stage().dataset.entrance).toBe('full');
    path = '/b';
    rerender(<PageEnter><h1>B</h1></PageEnter>);
    expect(stage().dataset.entrance).toBe('full');
    path = '/a';
    rerender(<PageEnter><h1>A</h1></PageEnter>);
    expect(stage().dataset.entrance).toBe('fast');
  });
});

describe('entrance fallback CSS', () => {
  it('moves blocks only without reduced motion and only on pages without step markers, ending without a transform', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(block).toContain(".page-enter[data-entrance='full']:not(:has([data-entrance-step])) > *");
    expect(block).toContain('backwards');
    expect(css).toMatch(/@keyframes page-rise\s*\{\s*from\s*\{[^}]*\}\s*\}/);
    expect(css).not.toMatch(/@keyframes page-rise[^@]*\bto\s*\{/);
  });

  it('leaves the route fade to the design system (one place)', () => {
    expect(css).not.toContain('::view-transition-old(page)');
  });
});
