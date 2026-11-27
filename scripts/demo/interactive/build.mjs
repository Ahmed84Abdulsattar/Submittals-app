/**
 * Builds the standalone interactive demo: ONE self-contained HTML file (no CDN, no fetch, no external fonts).
 *   1. runs the web app's own mock seed in Node (data/export-seed.ts) and keeps the result as JSON;
 *   2. bundles src/main.ts with esbuild (@innovo/domain bundled from source, so every KPI uses the real rules);
 *   3. inlines the script, the CSS, Poppins 400/500/600 (latin, base64) and the data into one HTML file.
 * Usage: node scripts/demo/interactive/build.mjs [--out <file.html>] [--skip-seed]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const require = createRequire(import.meta.url);
const esbuild = require(join(repo, 'node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild'));

const args = process.argv.slice(2);
const outArg = args.indexOf('--out');
const OUT = outArg >= 0 ? resolve(args[outArg + 1]) : join(homedir(), 'Desktop', 'Innovo Submittals - Interactive Demo.html');
const work = join(tmpdir(), 'innovo-interactive-demo');
mkdirSync(work, { recursive: true });
const seedJson = join(work, 'seed.json');

async function exportSeed() {
  const script = join(work, 'export-seed.mjs');
  await esbuild.build({
    entryPoints: [join(here, 'data/export-seed.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: script,
    alias: { '@': join(repo, 'apps/web/src') },
    nodePaths: [join(repo, 'apps/web/node_modules')],
    banner: { js: 'import { createRequire as __cr } from "module"; const require = __cr(import.meta.url);' },
    logLevel: 'warning',
  });
  execFileSync(process.execPath, [script, seedJson], { stdio: 'inherit' });
}

const seedPlugin = {
  name: 'virtual-seed',
  setup(build) {
    build.onResolve({ filter: /^virtual:seed$/ }, () => ({ path: seedJson, namespace: 'seed' }));
    build.onLoad({ filter: /.*/, namespace: 'seed' }, () => ({ contents: readFileSync(seedJson, 'utf8'), loader: 'json' }));
  },
};

async function bundleApp() {
  const result = await esbuild.build({
    entryPoints: [join(here, 'src/main.ts')],
    bundle: true,
    format: 'iife',
    target: ['es2022', 'chrome100', 'safari15', 'firefox100', 'edge100'],
    minify: true,
    write: false,
    legalComments: 'none',
    alias: { '@innovo/domain': join(repo, 'packages/domain/src/index.ts') },
    loader: { '.svg': 'text' },
    plugins: [seedPlugin],
    logLevel: 'warning',
  });
  return result.outputFiles[0].text;
}

function fontFaces() {
  const dir = join(repo, 'node_modules/.pnpm/@fontsource+poppins@5.3.0/node_modules/@fontsource/poppins/files');
  return [400, 500, 600].map((w) => {
    const b64 = readFileSync(join(dir, `poppins-latin-${w}-normal.woff2`)).toString('base64');
    return `@font-face{font-family:'Poppins';font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64}) format('woff2');}`;
  }).join('\n');
}

function styles() {
  const files = ['styles/tokens.css', 'styles/app.css', 'styles/pages.css', 'styles/b.css'].map((f) => join(here, 'src', f)).filter(existsSync);
  return files.map((f) => readFileSync(f, 'utf8')).join('\n');
}

const favicon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#122023"/><circle cx="16" cy="16" r="8" fill="none" stroke="#9ef3ee" stroke-width="3"/></svg>')}`;

function html(js, css) {
  // No network at all: the CSP blocks every request that is not inline or a data: URL.
  const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:";
  const safeJs = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  return `<!doctype html>
<html lang="en-GB" data-theme="light">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Innovo Submittals · Interactive demo</title>
<link rel="icon" href="${favicon}">
<style>${fontFaces()}\n${css}</style>
</head>
<body>
<noscript><p style="padding:2rem;font-family:sans-serif">This demo needs JavaScript. Open the file in Edge, Chrome, Safari or Firefox.</p></noscript>
<div id="app"></div>
<script>${safeJs}</script>
</body>
</html>
`;
}

const started = Date.now();
if (!args.includes('--skip-seed') || !existsSync(seedJson)) await exportSeed();
const js = await bundleApp();
const page = html(js, styles());
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, page);
const mb = (statSync(OUT).size / 1024 / 1024).toFixed(2);
console.log(`Interactive demo: ${OUT} (${mb} MB, ${((Date.now() - started) / 1000).toFixed(1)} s)`);
if (Number(mb) >= 6) {
  console.error('The demo is 6 MB or more: too big to e-mail comfortably.');
  process.exit(1);
}
