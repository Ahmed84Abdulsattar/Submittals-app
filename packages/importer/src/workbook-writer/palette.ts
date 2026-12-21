/**
 * Colours of the exported workbooks: the Innovo brand (docs/branding/brand-notes.md) and the status palette of the app.
 * The importer may not depend on @innovo/ui, so the light status palette is mirrored here from
 * packages/ui/src/tokens.ts (`statusPalette.light`); palette.test.ts fails when the two drift apart.
 */

export const BRAND = {
  /** Primary: text, header backgrounds. */
  slate: '#122023',
  white: '#FFFFFF',
  /** Light surface of the app (zebra rows, summary header). */
  surface: '#F4F6F6',
  grey: '#A2ACAB',
  /** Light amber for "corrected in app" (brand support colour cream). */
  cream: '#F5F2B8',
} as const;

export interface StatusSwatch {
  readonly mark: string;
  readonly ink: string;
  readonly edge: string;
}

/** Mirror of `statusPalette.light` in packages/ui/src/tokens.ts. */
export const STATUS_PALETTE = {
  A: { mark: '#2A9A82', ink: '#122023', edge: '#2A9A82' },
  B: { mark: '#85E9B6', ink: '#122023', edge: '#17895B' },
  C: { mark: '#CB4644', ink: '#FFFFFF', edge: '#CB4644' },
  D: { mark: '#8E0D39', ink: '#FFFFFF', edge: '#8E0D39' },
  E: { mark: '#6E67BD', ink: '#FFFFFF', edge: '#6E67BD' },
  UR: { mark: '#005381', ink: '#FFFFFF', edge: '#005381' },
  NS: { mark: '#C6A758', ink: '#122023', edge: '#8A6E1F' },
  TR: { mark: '#A2ACAB', ink: '#122023', edge: '#6F8695' },
} as const satisfies Record<string, StatusSwatch>;

export type StatusLetter = keyof typeof STATUS_PALETTE;

/** The app's badge tint: the mark at alpha 0x29 (16 %, `--status-*-tint`) over white. */
export const TINT_ALPHA = 0x29 / 0xff;

/** `colour` laid at `alpha` over `under` (both #RRGGBB), as #RRGGBB. */
export function blend(colour: string, alpha: number, under: string = BRAND.white): string {
  const channel = (hex: string, i: number): number => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mixed = [0, 1, 2].map((i) => Math.round(channel(colour, i) * alpha + channel(under, i) * (1 - alpha)));
  return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** Secondary text: slate at 70 % over white (brand notes: not grey, so it passes AA). */
export const MUTED_TEXT = blend(BRAND.slate, 0.7);
/** Thin cell borders: the brand grey at 40 % over white. */
export const BORDER = blend(BRAND.grey, 0.4);

/** Badge background of a status letter (A B C D E TR UR NS, any case); null for anything else. */
export function statusTint(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const letter = value.trim().toUpperCase();
  return letter in STATUS_PALETTE ? blend(STATUS_PALETTE[letter as StatusLetter].mark, TINT_ALPHA) : null;
}

/** ARGB for exceljs ('#RRGGBB' -> 'FFRRGGBB'). */
export const argb = (hex: string): string => `FF${hex.slice(1).toUpperCase()}`;
