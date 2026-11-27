import { encodePng } from './png';

/**
 * Generated demo "photos" for the mock (D43): a dusk sky in brand colours over a skyline of simple towers with lit
 * windows. Drawn pixel by pixel from a seed, so it needs no canvas and no real photo in git; the same pixels come out in
 * the browser and in Node tests.
 */

type Rgb = readonly [number, number, number];

const hex = (value: string): Rgb => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
];

/** Brand palette (docs/branding/brand-notes.md): sky top, sky horizon, glow, towers, lit windows. */
type Palette = readonly [Rgb, Rgb, Rgb, Rgb, Rgb];
const OCEAN: Palette = [
  hex('#122023'),
  hex('#208AAE'),
  hex('#9EF3EE'),
  hex('#0B1517'),
  hex('#F5F2B8'),
];
const PALETTES: readonly Palette[] = [
  OCEAN,
  [hex('#122023'), hex('#6F8695'), hex('#BAB1A0'), hex('#0E1A1C'), hex('#F5F2B8')],
  [hex('#122023'), hex('#157A6E'), hex('#8BA8C8'), hex('#0A1416'), hex('#9EF3EE')],
];

interface Tower {
  readonly index: number;
  readonly x0: number;
  readonly x1: number;
  readonly top: number;
}

/** Small deterministic PRNG (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A row of towers: widths and heights as fractions of the image, gaps between them. */
function towers(width: number, height: number, next: () => number, tall: number): Tower[] {
  const list: Tower[] = [];
  let x = Math.round(-width * 0.03 * next());
  while (x < width) {
    const w = Math.round(width * (0.035 + next() * 0.06));
    const top = Math.round(height * (tall + next() * 0.4));
    list.push({ index: list.length, x0: x, x1: x + w, top });
    x += w + Math.round(width * (0.004 + next() * 0.03));
  }
  return list;
}

/** For each column the highest tower covering it. */
function columns(list: readonly Tower[], width: number): (Tower | undefined)[] {
  const at: (Tower | undefined)[] = Array.from({ length: width }, () => undefined);
  for (const t of list)
    for (let x = Math.max(0, t.x0); x < Math.min(width, t.x1); x += 1)
      if (t.top < (at[x]?.top ?? Infinity)) at[x] = t;
  return at;
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

interface Scene {
  readonly width: number;
  readonly height: number;
  readonly palette: Palette;
  readonly back: readonly (Tower | undefined)[];
  readonly front: readonly (Tower | undefined)[];
  readonly cell: number;
  readonly lit: (tower: number, col: number, row: number) => boolean;
}

function sky({ height, palette }: Scene, y: number): Rgb {
  const [top, horizon, glow] = palette;
  const t = y / height;
  const base = mix(top, horizon, Math.min(1, Math.pow(t / 0.85, 1.6)));
  return mix(base, glow, Math.exp(-Math.pow((t - 0.78) / 0.16, 2)) * 0.5);
}

/** A lit window of a front tower: a grid fitted inside the tower with a margin on both sides. */
function isLitWindow(s: Scene, t: Tower, x: number, y: number): boolean {
  const margin = Math.round(s.cell * 0.6);
  const cols = Math.floor((t.x1 - t.x0 - 2 * margin) / s.cell);
  const dx = x - t.x0 - margin;
  const dy = y - t.top - margin;
  if (dx < 0 || dy < 0) return false;
  const rowHeight = Math.round(s.cell * 1.4);
  const col = Math.floor(dx / s.cell);
  if (col >= cols || dx % s.cell < s.cell * 0.35 || dy % rowHeight < rowHeight * 0.45) return false;
  return s.lit(t.index, col, Math.floor(dy / rowHeight));
}

function pixel(s: Scene, x: number, y: number): Rgb {
  const [, , , body, light] = s.palette;
  const front = s.front[x];
  if (front !== undefined && y >= front.top) {
    if (isLitWindow(s, front, x, y)) return mix(body, light, 0.7);
    return mix(body, sky(s, y), 0.1);
  }
  const back = s.back[x];
  if (back !== undefined && y >= back.top) return mix(body, sky(s, y), 0.55);
  return sky(s, y);
}

function scene(width: number, height: number, seed: number): Scene {
  const next = random(seed + 1);
  const palette = PALETTES[seed % PALETTES.length] ?? OCEAN;
  const back = columns(towers(width, height, next, 0.12), width);
  const front = columns(towers(width, height, next, 0.38), width);
  const litSeed = Math.floor(next() * 1e9);
  const lit = (tower: number, col: number, row: number) =>
    random(litSeed ^ (tower * 7919 + col * 104729 + row * 1299709))() < 0.24;
  return { width, height, palette, back, front, cell: Math.max(4, Math.round(width / 150)), lit };
}

/** A PNG of `width` x `height` from the seed; null when the platform cannot compress (no photo then). */
export async function placeholderPhoto(
  width: number,
  height: number,
  seed: number,
): Promise<Uint8Array | null> {
  const s = scene(width, height, seed);
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixel(s, x, y);
      const i = (y * width + x) * 3;
      rgb[i] = r;
      rgb[i + 1] = g;
      rgb[i + 2] = b;
    }
  return encodePng(width, height, rgb);
}
