#!/usr/bin/env node
/**
 * Builds the stakeholder walkthrough: ONE self-contained HTML file (images as base64 data URIs, inline CSS / JS, the
 * Poppins font embedded when installed) that opens from file:// in any browser, offline.
 *
 * Usage: node scripts/demo/build-walkthrough.mjs <capture-dir> <output.html>
 *   <capture-dir>  folder written by e2e/stakeholder-walkthrough.spec.ts (steps.json + the JPEG screenshots)
 * No dependencies.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIENT_JS } from './walkthrough-client.mjs';
import { CSS } from './walkthrough-style.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GROUPS = ['Overview', 'Logs', 'Import', 'Follow-up', 'Admin'];

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function readSteps(dir) {
  const steps = JSON.parse(readFileSync(join(dir, 'steps.json'), 'utf8'));
  if (!Array.isArray(steps) || steps.length === 0) throw new Error(`No steps in ${join(dir, 'steps.json')}`);
  const images = {};
  for (const step of steps) {
    const file = join(dir, step.image);
    if (!existsSync(file)) throw new Error(`Missing image ${file}`);
    images[step.image] = `data:image/${/\.png$/i.test(step.image) ? 'png' : 'jpeg'};base64,${readFileSync(file).toString('base64')}`;
  }
  return { steps, images };
}

/** Poppins 400 / 600 (latin) from the installed @fontsource package; the system font stack is the fallback. */
function fontFaces() {
  const store = join(ROOT, 'node_modules', '.pnpm');
  if (!existsSync(store)) return '';
  const pkg = readdirSync(store).find((d) => d.startsWith('@fontsource+poppins@'));
  if (pkg === undefined) return '';
  const files = join(store, pkg, 'node_modules', '@fontsource', 'poppins', 'files');
  return [400, 500, 600]
    .map((weight) => [weight, join(files, `poppins-latin-${weight}-normal.woff2`)])
    .filter(([, file]) => existsSync(file))
    .map(([weight, file]) => `@font-face{font-family:'Poppins';font-style:normal;font-display:swap;font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(file).toString('base64')}) format('woff2')}`)
    .join('\n');
}

function logo() {
  const file = join(ROOT, 'docs', 'branding', 'logo', 'innovo-white.svg');
  if (!existsSync(file)) return '';
  return readFileSync(file, 'utf8').replace(/<\?xml[^>]*>/, '').replace('<svg ', '<svg aria-hidden="true" focusable="false" ').replace(/role="img"\s*/, '').replace(/aria-label="[^"]*"\s*/, '');
}

function stepList(steps) {
  const groups = GROUPS.filter((g) => steps.some((s) => s.group === g));
  const other = steps.filter((s) => !GROUPS.includes(s.group));
  if (other.length > 0) throw new Error(`Unknown group(s): ${[...new Set(other.map((s) => s.group))].join(', ')}`);
  const items = groups.map((g) => {
    const lis = steps
      .map((s, i) => ({ s, n: i + 1 }))
      .filter(({ s }) => s.group === g)
      .map(({ s, n }) => `<li><button type="button" data-step="${n}"><span class="n">${n}</span><span>${escapeHtml(s.title)}</span></button></li>`)
      .join('');
    return `<h2>${escapeHtml(g)}</h2><ol>${lis}</ol>`;
  });
  const intro = '<ol><li><button type="button" class="intro-link" data-step="0"><span class="n">i</span><span>About this preview</span></button></li></ol>';
  return intro + items.join('');
}

function introHtml(count) {
  return `<section id="intro" class="intro" aria-labelledby="intro-title"><div class="card">
<h2 id="intro-title">Innovo Submittals: a guided preview</h2>
<p>Innovo Submittals turns the project Shop Drawing, Material and As Built logs into one live dashboard and register: see where every
submittal stands, what is overdue, what was approved or must be revised, and how each project and subcontractor is doing.</p>
<p class="note">This is a preview with sample data, not the live system. The projects, people and figures are examples.</p>
<p>The tour has ${count} short steps, from signing in to importing an Excel log and following up.</p>
<ul>
<li>Click the <strong>pulsing outline</strong> on a screenshot to do what a user would click next.</li>
<li>Or use <strong>Next</strong> and <strong>Previous</strong>, the <kbd>&larr;</kbd> <kbd>&rarr;</kbd> keys, or pick a step in the list.</li>
</ul>
<button type="button" id="start" class="btn primary start">Start the tour</button>
</div></section>`;
}

function stageHtml() {
  return `<section id="stage" class="stage" aria-label="Screenshot" hidden>
<div id="view" class="view"><div id="shot" class="shot"><img id="shot-img" alt="" decoding="async"><button type="button" id="hotspot" class="hotspot" hidden></button></div></div>
</section>
<div class="panel"><div id="panel-text" class="text"><p id="eyebrow" class="eyebrow"></p><h3 id="title"></h3><p id="caption" class="caption"></p></div>
<div class="nav"><button type="button" id="prev" class="btn">Previous</button><button type="button" id="next" class="btn primary">Next</button></div></div>`;
}

function page({ steps, images }) {
  const data = JSON.stringify({ steps, images }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Innovo Submittals - Design and Workflow Preview</title>
<style>${fontFaces()}
${CSS}</style></head>
<body>
<header class="top">
<button type="button" id="menu" class="menu" aria-expanded="false" aria-controls="steps">Steps</button>
${logo()}
<h1>Innovo Submittals <span>&mdash;</span> design &amp; workflow preview</h1>
<span class="tag">Sample data &middot; not live</span>
<span id="count" class="count" aria-hidden="true"></span>
</header>
<div class="layout">
<nav id="steps" class="steps" aria-label="Steps">${stepList(steps)}</nav>
<main class="main-col">
${introHtml(steps.length)}
${stageHtml()}
<p id="live" class="sr" aria-live="polite"></p>
</main></div>
<script type="application/json" id="walkthrough-data">${data}</script>
<script>${CLIENT_JS}</script>
</body></html>
`;
}

function main() {
  const [dirArg, outArg] = process.argv.slice(2);
  if (!dirArg || !outArg) {
    console.error('Usage: node scripts/demo/build-walkthrough.mjs <capture-dir> <output.html>');
    process.exit(2);
  }
  const html = page(readSteps(resolve(dirArg)));
  const out = resolve(outArg);
  writeFileSync(out, html);
  const mb = (statSync(out).size / 1024 / 1024).toFixed(2);
  console.log(`Wrote ${out} (${mb} MB)`);
}

main();
