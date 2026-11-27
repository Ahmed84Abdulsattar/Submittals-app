import { statusCodes, statusPalette, type StatusCode } from './tokens';

/**
 * THE status to colour map (docs/design/v2-direction.md 3.4). Every chart, chip, badge and tile reads its colour
 * here, so one status has one colour everywhere. Values are CSS variables from tokens-status.css, so they follow
 * the light / dark theme (and `.ui-on-dark` panels). The hex values live in `statusPalette` (tokens.ts).
 */
export interface StatusColour {
  /** Fill of a chart segment, chip or meter. */
  mark: string;
  /** Letter colour on the mark. */
  ink: string;
  /** Border / ring; use it for fills below 3:1 on the surface. */
  edge: string;
  /** Badge background (mark at 16 % light / 24 % dark). */
  tint: string;
}

const colourOf = (key: string): StatusColour => ({
  mark: `var(--status-${key})`,
  ink: `var(--status-${key}-ink)`,
  edge: `var(--status-${key}-edge)`,
  tint: `var(--status-${key}-tint)`,
});

export const statusColor: Record<StatusCode, StatusColour> = {
  A: colourOf('a'),
  B: colourOf('b'),
  C: colourOf('c'),
  D: colourOf('d'),
  E: colourOf('e'),
  UR: colourOf('ur'),
  NS: colourOf('ns'),
  TR: colourOf('tr'),
};

/** KPI buckets the API returns when it does not break a figure down by letter. They reuse the letter colours. */
export const bucketCodes = ['A·B', 'C·D', 'UR', 'NS', 'E·TR'] as const;
export type BucketCode = (typeof bucketCodes)[number];

export const bucketStatus: Record<BucketCode, StatusCode> = {
  'A·B': 'A',
  'C·D': 'C',
  UR: 'UR',
  NS: 'NS',
  'E·TR': 'E',
};

const isStatusCode = (code: string): code is StatusCode =>
  (statusCodes as readonly string[]).includes(code);
const isBucketCode = (code: string): code is BucketCode => code in bucketStatus;

/**
 * Colour key of a status letter or bucket label ("A", "UR", "A·B"). Undefined for anything else:
 * callers must then render the grey "?" state (see StatusChip), never a fallback colour.
 */
export function statusKeyOf(code: string): StatusCode | undefined {
  const upper = code.trim().toUpperCase();
  if (isStatusCode(upper)) return upper;
  return isBucketCode(upper) ? bucketStatus[upper] : undefined;
}

/** Colour of a letter or bucket, or undefined when the code is not part of the palette. */
export function statusColorOf(code: string): StatusColour | undefined {
  const key = statusKeyOf(code);
  return key ? statusColor[key] : undefined;
}

/**
 * Dark-palette colours as literal values, for marks that sit on the slate hero in either theme (chips and meters in
 * hero tiles). The CSS variables follow .ui-on-dark too; this is the belt-and-braces path that cannot be overridden.
 */
export function statusColorDark(code: string): StatusColour | undefined {
  const key = statusKeyOf(code);
  if (!key) return undefined;
  const swatch = statusPalette.dark[key];
  return { mark: swatch.mark, ink: swatch.ink, edge: swatch.edge, tint: swatch.mark };
}
