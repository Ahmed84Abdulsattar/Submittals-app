import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Locator, Page, TestInfo } from '@playwright/test';
import { expect } from './helpers';

/**
 * axe-core scans for the pages check: WCAG 2.0 / 2.1 level A and AA rules only.
 * Every scan is written to test-results/a11y/<variant>/<name>.json (all violations, any impact) and attached to the
 * test; a test fails only on serious or critical violations (the target is zero).
 */
export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] as const;
const BLOCKING = new Set(['serious', 'critical']);
const OUT = join(process.cwd(), 'test-results', 'a11y');

export type Theme = 'light' | 'dark';
export interface Variant {
  theme: Theme;
  width: 1440 | 360;
}
export const VARIANTS: readonly Variant[] = [
  { theme: 'light', width: 1440 },
  { theme: 'dark', width: 360 },
];
export const variantName = (v: Variant): string => `${v.theme}-${v.width}`;
export const viewportOf = (v: Variant): { width: number; height: number } => ({ width: v.width, height: v.width === 360 ? 800 : 900 });

/** Sets the theme cookie before the first page load (the server renders `<html data-theme>`, so no flash). */
export async function useTheme(context: BrowserContext, theme: Theme, baseURL: string | undefined): Promise<void> {
  await context.addCookies([{ name: 'innovo.theme', value: theme, url: baseURL ?? 'http://localhost:3100' }]);
}

/**
 * Waits for a settled page: loaded, fonts ready, nothing busy. Every loading part of the app sets aria-busy (tables,
 * KPI strip, charts, the shell during navigation), which says more than an idle network: polling never idles.
 */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
  // A colour fade still running (a control that just turned on) is not what the user reads: let it land first.
  await page.evaluate(async () => {
    const fades = document.getAnimations().filter((a) => a instanceof CSSTransition);
    await Promise.all(fades.map((a) => a.finished.catch(() => undefined)));
  });
}

interface Finding {
  id: string;
  impact: string | null | undefined;
  help: string;
  helpUrl: string;
  nodes: number;
  targets: string[];
}

/** Runs axe on the page (or one dialog / region), records everything and fails on serious or critical violations. */
export async function scan(page: Page, info: TestInfo, name: string, scope?: Locator): Promise<Finding[]> {
  await settle(page);
  let builder = new AxeBuilder({ page }).withTags([...WCAG_TAGS]);
  if (scope) {
    const handle = await scope.first().elementHandle();
    const marker = `a11y-scope-${Date.now()}`;
    await handle?.evaluate((el, m) => el.setAttribute('data-a11y-scope', m), marker);
    builder = builder.include(`[data-a11y-scope="${marker}"]`);
  }
  const result = await builder.analyze();
  const findings: Finding[] = result.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    helpUrl: v.helpUrl,
    nodes: v.nodes.length,
    targets: v.nodes.slice(0, 10).map((n) => n.target.join(' ')),
  }));
  const record = { name, url: page.url(), project: info.project.name, title: info.title, passes: result.passes.length, incomplete: result.incomplete.length, violations: findings };
  const dir = join(OUT, info.titlePath[1] ?? 'misc');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(record, null, 2));
  await info.attach(`axe-${name}.json`, { body: JSON.stringify(record, null, 2), contentType: 'application/json' });
  const blocking = findings.filter((f) => BLOCKING.has(f.impact ?? ''));
  expect.soft(blocking, `${name}: serious / critical axe violations`).toEqual([]);
  return findings;
}
