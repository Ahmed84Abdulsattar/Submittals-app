import { chartColors, colors } from '../tokens';

/*
 * Stand-in "photos" for stories: SVG data URLs drawn from the brand palette (no network, no real project photo in
 * git; the owner's i128 photo stays in source-data/, which is ignored). A sky, a skyline of towers and a ground plane;
 * `light` is the worst case for the fade (a near-white photo), so the AA story can be judged by eye.
 */
type Palette = readonly [sky: string, haze: string, near: string, far: string, ground: string];

const palettes = {
  dusk: [chartColors.ocean, colors.sky, colors.slate, colors.steel, colors.grey],
  day: [colors.sky, colors.surface, colors.steel, colors.grey, chartColors.sand],
  teal: [chartColors.teal, colors.aqua, colors.slate, chartColors.ocean, colors.steel],
  light: [colors.white, colors.surface, colors.surface, colors.white, colors.white],
} satisfies Record<string, Palette>;

function towers(seed: number, colour: string, base: number, scale: number): string {
  return Array.from({ length: 9 }, (_, i) => {
    const w = 70 + ((seed * (i + 3)) % 60);
    const h = (140 + ((seed * 37 * (i + 1)) % 260)) * scale;
    const x = i * 150 + ((seed * 11 * i) % 40);
    return `<rect x="${x}" y="${base - h}" width="${w}" height="${h}" fill="${colour}"/>`;
  }).join('');
}

export function samplePhoto(kind: keyof typeof palettes = 'dusk', seed = 3): string {
  const [sky, haze, near, far, ground] = palettes[kind];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky}"/><stop offset="1" stop-color="${haze}"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#s)"/>${towers(seed + 2, far, 720, 0.8)}${towers(seed, near, 760, 1)}
<rect y="740" width="1600" height="160" fill="${ground}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** A sample project for the thumbnail stories. */
export interface SampleTile {
  id: string;
  code: string;
  name: string;
  href: string;
  photoUrl: string | null;
}

export const sampleTiles: SampleTile[] = [
  {
    id: '1',
    code: 'i128',
    name: 'Dubai Police Academy',
    href: '#i128',
    photoUrl: samplePhoto('dusk', 3),
  },
  { id: '2', code: 'i125', name: 'Marina Heights', href: '#i125', photoUrl: samplePhoto('day', 5) },
  { id: '3', code: 'i121', name: 'Palm Court', href: '#i121', photoUrl: null },
  { id: '4', code: 'i119', name: 'Creek Tower', href: '#i119', photoUrl: samplePhoto('teal', 7) },
  {
    id: '5',
    code: 'i117',
    name: 'Harbour Gate',
    href: '#i117',
    photoUrl: samplePhoto('dusk', 9),
  },
  { id: '6', code: 'i110', name: 'Al Safa Villas', href: '#i110', photoUrl: null },
];
