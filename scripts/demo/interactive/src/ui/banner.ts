/**
 * Photo banner and portfolio mosaic (D43). No real photos: each project gets a generated SVG "photo" (a skyline at
 * dusk, seeded so it is the same on every load); a project without a photo shows the brand's concentric rings.
 */
import { h, s, type Child } from '../core/dom';
import { overline } from './chips';
import { rings } from './layout';

/** Deterministic pseudo-random numbers (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed * 2654435761 + 1013904223;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTES = [
  { sky: ['#0b2a33', '#145466', '#5fb7c2'], glow: '#9ef3ee', build: ['#0a1a1f', '#0f262d', '#123039'], win: '#9ef3ee' },
  { sky: ['#101b33', '#2b3f73', '#c98f6b'], glow: '#f5c89a', build: ['#0b1222', '#131d36', '#1a2643'], win: '#f5e2b8' },
  { sky: ['#0c1f26', '#1d4b5c', '#8ba8c8'], glow: '#91a6ff', build: ['#08161b', '#0e232b', '#133140'], win: '#d0fcf9' },
];

/** Generated skyline photo of a project (`seed` picks palette and layout). */
export function projectPhoto(seed: number, label: string): SVGSVGElement {
  const W = 800, H = 450;
  const pal = PALETTES[seed % PALETTES.length] ?? PALETTES[0]!;
  const rnd = seeded(seed + 7);
  const id = `ph${seed}-${Math.floor(rnd() * 1e6)}`;
  const parts: SVGElement[] = [
    s('defs', null,
      s('linearGradient', { id: `${id}-sky`, x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { offset: '0%', 'stop-color': pal.sky[0] }), s('stop', { offset: '62%', 'stop-color': pal.sky[1] }), s('stop', { offset: '100%', 'stop-color': pal.sky[2] })),
      s('radialGradient', { id: `${id}-glow`, cx: '70%', cy: '78%', r: '55%' },
        s('stop', { offset: '0%', 'stop-color': pal.glow, 'stop-opacity': 0.45 }), s('stop', { offset: '100%', 'stop-color': pal.glow, 'stop-opacity': 0 }))),
    s('rect', { width: W, height: H, fill: `url(#${id}-sky)` }),
    s('rect', { width: W, height: H, fill: `url(#${id}-glow)` }),
  ];
  for (let layer = 0; layer < 3; layer += 1) {
    let x = -20 + rnd() * 30;
    while (x < W) {
      const bw = 34 + rnd() * (layer === 2 ? 70 : 50);
      const bh = (layer === 0 ? 150 : layer === 1 ? 210 : 260) * (0.45 + rnd() * 0.75);
      const top = H - bh;
      parts.push(s('rect', { x, y: top, width: bw, height: bh + 2, fill: pal.build[layer] }));
      if (rnd() > 0.6) parts.push(s('rect', { x: x + bw / 2 - 1, y: top - 18 - rnd() * 22, width: 2, height: 40, fill: pal.build[layer] }));
      if (layer > 0) {
        for (let wy = top + 10; wy < H - 8; wy += 11) {
          for (let wx = x + 5; wx < x + bw - 6; wx += 8) {
            if (rnd() > (layer === 2 ? 0.72 : 0.84))
              parts.push(s('rect', { x: wx, y: wy, width: 3, height: 4, fill: pal.win, opacity: (0.35 + rnd() * 0.6).toFixed(2) }));
          }
        }
      }
      x += bw + (layer === 2 ? 14 + rnd() * 40 : 2 + rnd() * 10);
    }
  }
  if (seed % 3 === 1) parts.push(s('rect', { x: 0, y: H - 46, width: W, height: 46, fill: pal.sky[1], opacity: 0.55 }));
  return s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', class: 'photo-svg', role: 'img', 'aria-label': label }, ...parts);
}

/** Photo seed per project code (as the app's seed: Tower 0, Marina 1, Harbour 2; Palm Court has none). */
export const PHOTO_SEEDS: Readonly<Record<string, number>> = { i128: 0, i125: 1, i150: 2 };

export interface ArtSource {
  readonly code: string;
  readonly name: string;
  /** A photo added in the demo (data: URL); null / absent = generated sample image or the brand rings. */
  readonly photo?: string | null;
}

/** The art of a project: its photo, else its generated sample image, else the brand rings. Fills its box. */
export function projectArt(p: ArtSource): Node {
  if (p.photo) return h('img', { class: 'photo-img', src: p.photo, alt: `${p.name} (project photo)` });
  const seed = PHOTO_SEEDS[p.code];
  return seed === undefined ? h('div', { class: 'ring-tile' }, rings()) : projectPhoto(seed, `${p.name} (generated sample image)`);
}

export interface BannerText {
  readonly tags: readonly string[];
  readonly title: string;
  readonly meta?: Child;
}

function bannerText(t: BannerText): HTMLElement {
  return h('div', { class: 'banner-text' },
    h('div', { class: 'hero-tags' }, t.tags.map((x, i) => overline(x, i > 0))),
    h('h1', { class: 'banner-title' }, t.title),
    t.meta ? h('p', { class: 'banner-meta' }, t.meta) : null);
}

/** Portfolio banner: text on slate at the left, one tile per project at the right (click = open that project). */
export function mosaicBanner(
  t: BannerText,
  tiles: readonly (ArtSource & { readonly onOpen: () => void })[],
): HTMLElement {
  return h('header', { class: 'banner mosaic ui-on-dark' },
    h('div', { class: 'mosaic-tiles', style: `--tiles:${Math.max(1, tiles.length)}` }, tiles.map((x) =>
      h('button', { type: 'button', class: 'mosaic-tile', 'aria-label': `Open ${x.name} (${x.code})`, on: { click: x.onOpen } },
        projectArt(x), h('span', { class: 'tile-code' }, x.code), h('span', { class: 'tile-name' }, x.name)))),
    h('div', { class: 'banner-shade' }),
    bannerText(t));
}

/** One project's banner: its photo full width under a slate gradient. */
export function projectBanner(p: ArtSource, t: BannerText): HTMLElement {
  return h('header', { class: 'banner photo ui-on-dark' },
    h('div', { class: 'banner-art' }, projectArt(p)),
    h('div', { class: 'banner-shade' }),
    bannerText(t));
}
