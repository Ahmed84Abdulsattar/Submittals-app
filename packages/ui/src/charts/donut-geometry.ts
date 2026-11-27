/** Geometry of the donut (SVG user units, viewBox 0 0 240 240). Pure functions so they are unit tested. */
export const VIEW = 240;
export const CENTRE = VIEW / 2;
/** Radius of the ring's centre line and its thickness. */
export const RING_R = 72;
export const RING_W = 28;
/** Letters sit outside the arc at this radius. */
export const LABEL_R = RING_R + RING_W / 2 + 14;
/** Gap between neighbouring arcs, in user units along the centre line (about 2 px at 200 px). */
export const GAP = 2;
/** Arcs narrower than this get no outside letter (the side list and the table carry it). */
export const MIN_LABEL_DEGREES = 18;

export interface Arc {
  index: number;
  /** Degrees clockwise from 12 o'clock. */
  start: number;
  end: number;
  mid: number;
  degrees: number;
}

/** Arcs for the values in order. Zero values get no arc; a single slice is a full ring. */
export function arcsOf(values: readonly number[]): Arc[] {
  const total = values.reduce((sum, v) => sum + Math.max(0, v), 0);
  if (total <= 0) return [];
  let cursor = 0;
  const arcs: Arc[] = [];
  values.forEach((v, index) => {
    if (v <= 0) return;
    const degrees = (v / total) * 360;
    arcs.push({ index, start: cursor, end: cursor + degrees, mid: cursor + degrees / 2, degrees });
    cursor += degrees;
  });
  return arcs;
}

const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;

export function pointAt(deg: number, radius: number): { x: number; y: number } {
  return { x: CENTRE + radius * Math.cos(rad(deg)), y: CENTRE + radius * Math.sin(rad(deg)) };
}

/** SVG path of an arc along the ring's centre line, shortened by half the gap at both ends. */
export function arcPath(arc: Arc, count: number): string {
  const trim = count > 1 ? (GAP / 2 / RING_R) * (180 / Math.PI) : 0;
  const start = arc.start + trim;
  const end = Math.min(arc.end - trim, start + 359.99);
  const a = pointAt(start, RING_R);
  const b = pointAt(end, RING_R);
  const large = end - start > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${RING_R} ${RING_R} 0 ${large} 1 ${b.x} ${b.y}`;
}
