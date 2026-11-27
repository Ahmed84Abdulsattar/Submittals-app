/**
 * D43 focal point of a project photo, in percent of the image: `{ x: 50, y: 50 }` is the centre. It is used as the
 * CSS `object-position` of a cover crop (the same meaning as `background-position` with `background-size: cover`),
 * so the banner, the mosaic tile, the thumbnail and the settings preview all crop alike.
 */
export interface FocalPoint {
  x: number;
  y: number;
}

export const CENTRE: FocalPoint = { x: 50, y: 50 };

const clampPercent = (n: number): number =>
  Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n * 10) / 10)) : 50;

/** Clamps both axes to 0-100 (one decimal); a non-finite value becomes the centre. */
export function clampFocal(focal: FocalPoint): FocalPoint {
  return { x: clampPercent(focal.x), y: clampPercent(focal.y) };
}

/** `object-position` for a focal point ("40% 30%"). */
export function focalPosition(focal: FocalPoint | undefined): string {
  const f = clampFocal(focal ?? CENTRE);
  return `${f.x}% ${f.y}%`;
}

/** "40% across, 30% down": the spoken value of the focal-point handle. */
export function focalText(focal: FocalPoint): string {
  const f = clampFocal(focal);
  return `${Math.round(f.x)}% across, ${Math.round(f.y)}% down`;
}
