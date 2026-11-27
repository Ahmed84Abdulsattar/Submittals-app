#!/usr/bin/env node
/**
 * Renders every Mermaid source in docs/diagrams/*.mmd to an SVG next to it (docs/diagrams/<name>.svg).
 *
 * Usage: pnpm docs:diagrams [name ...]      (no names = all diagrams)
 *
 * Uses the `mermaid` package from node_modules inside Playwright's Chromium, so it works offline and needs no
 * extra CLI. The SVGs are committed so the diagrams can be viewed without a Mermaid renderer.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DIAGRAMS = join(ROOT, 'docs', 'diagrams');
const MERMAID = join(ROOT, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');

const wanted = new Set(process.argv.slice(2));
const sources = readdirSync(DIAGRAMS)
  .filter((file) => file.endsWith('.mmd'))
  .filter((file) => wanted.size === 0 || wanted.has(basename(file, '.mmd')))
  .sort();

if (sources.length === 0) {
  console.error('No matching .mmd files in docs/diagrams');
  process.exit(1);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><html><body></body></html>');
await page.addScriptTag({ path: MERMAID });
await page.evaluate(() => {
  // Neutral theme, plain text labels (no foreignObject HTML), so the SVG renders the same everywhere.
  window.mermaid.initialize({
    startOnLoad: false,
    theme: 'neutral',
    securityLevel: 'strict',
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    fontFamily: 'Segoe UI, Helvetica, Arial, sans-serif',
  });
});

let failed = 0;
for (const file of sources) {
  const name = basename(file, '.mmd');
  const text = readFileSync(join(DIAGRAMS, file), 'utf8');
  try {
    const svg = await page.evaluate(
      async ({ id, definition }) => (await window.mermaid.render(id, definition)).svg,
      { id: `d-${name.replace(/[^a-z0-9]/gi, '-')}`, definition: text },
    );
    writeFileSync(join(DIAGRAMS, `${name}.svg`), `${svg}\n`);
    console.log(`rendered ${name}.svg`);
  } catch (error) {
    failed += 1;
    console.error(`FAILED ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

await browser.close();
process.exit(failed === 0 ? 0 : 1);
