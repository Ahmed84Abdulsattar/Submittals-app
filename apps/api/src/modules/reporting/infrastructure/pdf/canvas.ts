import { LOGO, LOGO_PATH } from './logo';
import type { Typography, Weight } from './typography';

/** A4 in points. Positions are measured from the top left corner. */
export const PAGE = { width: 595, height: 842, margin: 40, top: 64, bottom: 56 } as const;
export const CONTENT = PAGE.width - 2 * PAGE.margin;

/** Innovo brand colours (docs/branding/brand-notes.md), with slate tints for the second text and the lines. */
export const COLOR = {
  slate: '#122023',
  muted: '#596366',
  white: '#FFFFFF',
  aqua: '#9EF3EE',
  tint: '#F1F6F7',
  line: '#D5DCDD',
  teal: '#157A6E',
  coral: '#FF6666',
  ocean: '#208AAE',
  sand: '#BAB1A0',
  steel: '#6F8695',
  sky: '#8BA8C8',
} as const;
export type Color = keyof typeof COLOR;

export interface TextStyle {
  readonly size: number;
  readonly weight?: Weight;
  readonly color?: Color;
  readonly align?: 'start' | 'end';
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const n = (value: number): string => String(Math.round(value * 100) / 100);
const rgb = (color: Color): string => [1, 3, 5].map((at) => (parseInt(COLOR[color].slice(at, at + 2), 16) / 255).toFixed(3)).join(' ');
/** How far the control points of a quarter circle lie from its ends. */
const ARC = 0.5523;

/** The drawing operations of one page. */
export class Canvas {
  private readonly ops: string[] = [];

  constructor(private readonly type: Typography) {}

  content(): Buffer {
    return Buffer.from(this.ops.join('\n'), 'latin1');
  }

  /** `y` is the baseline of the text. */
  text(text: string, x: number, y: number, { size, weight = 'regular', color = 'slate', align = 'start' }: TextStyle): void {
    let at = align === 'end' ? x - this.type.width(text, size, weight) : x;
    for (const { key, glyphs, units } of this.type.runs(text, weight)) {
      const codes = glyphs.map((glyph) => glyph.toString(16).padStart(4, '0')).join('');
      this.ops.push(`BT ${rgb(color)} rg /${key} ${size} Tf ${n(at)} ${n(PAGE.height - y)} Td <${codes}> Tj ET`);
      at += (units * size) / 1000;
    }
  }

  rect({ x, y, width, height }: Box, color: Color): void {
    if (width <= 0 || height <= 0) return;
    this.ops.push(`${rgb(color)} rg ${n(x)} ${n(PAGE.height - y - height)} ${n(width)} ${n(height)} re f`);
  }

  /** A box with round corners; `ends` rounds only the far end of a bar (right) or a column (top). */
  rounded(box: Box, color: Color, radius: number, ends: 'all' | 'right' | 'top' = 'all'): void {
    const r = Math.min(radius, box.width / 2, box.height / 2);
    if (r <= 0) return this.rect(box, color);
    const [left, right] = [box.x, box.x + box.width];
    const [top, bottom] = [PAGE.height - box.y, PAGE.height - box.y - box.height];
    const [tl, tr, br, bl] = [ends === 'right' ? 0 : r, r, ends === 'top' ? 0 : r, ends === 'all' ? r : 0];
    const c = 1 - ARC;
    this.ops.push(
      [
        `${rgb(color)} rg ${n(left + tl)} ${n(top)} m ${n(right - tr)} ${n(top)} l`,
        `${n(right - tr * c)} ${n(top)} ${n(right)} ${n(top - tr * c)} ${n(right)} ${n(top - tr)} c`,
        `${n(right)} ${n(bottom + br)} l ${n(right)} ${n(bottom + br * c)} ${n(right - br * c)} ${n(bottom)} ${n(right - br)} ${n(bottom)} c`,
        `${n(left + bl)} ${n(bottom)} l ${n(left + bl * c)} ${n(bottom)} ${n(left)} ${n(bottom + bl * c)} ${n(left)} ${n(bottom + bl)} c`,
        `${n(left)} ${n(top - tl)} l ${n(left)} ${n(top - tl * c)} ${n(left + tl * c)} ${n(top)} ${n(left + tl)} ${n(top)} c f`,
      ].join('\n'),
    );
  }

  /** A hairline across. */
  line(x: number, y: number, width: number, color: Color = 'line'): void {
    this.ops.push(`${rgb(color)} RG 0.5 w ${n(x)} ${n(PAGE.height - y)} m ${n(x + width)} ${n(PAGE.height - y)} l S`);
  }

  /** The brand's ten circles as thin lines, cut to the band they decorate. */
  circles(band: Box, cx: number, cy: number, step: number, color: Color): void {
    this.ops.push(`q ${n(band.x)} ${n(PAGE.height - band.y - band.height)} ${n(band.width)} ${n(band.height)} re W n ${rgb(color)} RG 0.35 w`);
    const y = PAGE.height - cy;
    for (let i = 1; i <= 10; i += 1) {
      const r = i * step;
      const k = r * ARC;
      this.ops.push(
        `${n(cx + r)} ${n(y)} m ${n(cx + r)} ${n(y + k)} ${n(cx + k)} ${n(y + r)} ${n(cx)} ${n(y + r)} c ${n(cx - k)} ${n(y + r)} ${n(cx - r)} ${n(y + k)} ${n(cx - r)} ${n(y)} c`,
        `${n(cx - r)} ${n(y - k)} ${n(cx - k)} ${n(y - r)} ${n(cx)} ${n(y - r)} c ${n(cx + k)} ${n(y - r)} ${n(cx + r)} ${n(y - k)} ${n(cx + r)} ${n(y)} c S`,
      );
    }
    this.ops.push('Q');
  }

  logo(x: number, y: number, width: number): void {
    const scale = width / LOGO.width;
    const factor = scale.toFixed(5);
    this.ops.push(`q ${factor} 0 0 -${factor} ${n(x - LOGO.left * scale)} ${n(PAGE.height - y + LOGO.top * scale)} cm ${rgb('white')} rg\n${LOGO_PATH}\nf Q`);
  }
}
