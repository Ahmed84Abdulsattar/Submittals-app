// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, '../../app/globals.css'), 'utf8');

describe('app styles', () => {
  it('moves nothing when a page loads: no page-entrance animation in the app styles', () => {
    expect(css).not.toContain('page-rise');
    expect(css).not.toContain('.page-enter');
  });

  it('keeps no rules for parts that are gone (compact header, low-performance flag)', () => {
    expect(css).not.toMatch(/\.compact-(title|bar)/);
    expect(css).not.toContain('data-perf');
  });

  it('leaves the route fade to the design system (one place)', () => {
    expect(css).not.toContain('::view-transition-old(page)');
  });
});
