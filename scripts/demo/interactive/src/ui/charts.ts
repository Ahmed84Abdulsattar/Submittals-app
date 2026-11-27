/**
 * Inline SVG / HTML charts in the status colours (CSS variables, so they follow the theme): donut, 100 % stacked
 * bars, monthly bars + cumulative line, rejection vs target, sparkline. Every figure passed in comes from
 * @innovo/domain; charts only draw it. Each mark has a text alternative (title / aria-label).
 */
import type { Rate } from '@innovo/domain';
import { h, icon, s } from '../core/dom';
import { count, monthShort, pct } from '../core/format';

export interface Segment {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly rate: Rate;
  /** CSS class suffix of the colour: a, b, c, d, e, tr, ur, ns, ab (approved), cd (revise), etr (other). */
  readonly cls: string;
}

/** Donut of the status split with the total in the middle and a legend (% first, count second). */
export function donut(segments: readonly Segment[], center: { readonly value: string; readonly label: string }): HTMLElement {
  const R = 52;
  const C = 2 * Math.PI * R;
  const total = segments.reduce((n, x) => n + x.count, 0);
  let offset = 0;
  const arcs = segments.filter((x) => x.count > 0).map((x) => {
    const len = (x.count / Math.max(1, total)) * C;
    const gap = segments.filter((y) => y.count > 0).length > 1 ? 1.6 : 0;
    const arc = s('circle', {
      cx: 70, cy: 70, r: R, class: `arc fill-${x.cls}`, 'stroke-dasharray': `${Math.max(0, len - gap)} ${C}`, 'stroke-dashoffset': -offset,
      transform: 'rotate(-90 70 70)',
    }, s('title', null, `${x.key}: ${pct(x.rate)} (${count(x.count)})`));
    offset += len;
    return arc;
  });
  const svg = s('svg', { viewBox: '0 0 140 140', class: 'donut-svg', role: 'img', 'aria-label': `${center.value} ${center.label}` },
    s('circle', { cx: 70, cy: 70, r: R, class: 'arc-track' }),
    ...arcs,
    s('text', { x: 70, y: 68, class: 'donut-value', 'text-anchor': 'middle' }, center.value),
    s('text', { x: 70, y: 86, class: 'donut-label', 'text-anchor': 'middle' }, center.label));
  const legend = h('ul', { class: 'legend-list' }, segments.map((x) =>
    h('li', { class: ['legend-row', x.count === 0 && 'is-zero'] },
      h('span', { class: ['chip-status', `s-${x.cls}`, 'chip-sm'], title: `${x.key}: ${x.label}` }, x.key),
      h('span', { class: 'legend-label' }, x.label),
      h('span', { class: 'legend-pct' }, pct(x.rate)),
      h('span', { class: 'legend-count' }, count(x.count)))));
  return h('div', { class: 'donut' }, svg, legend);
}

export interface StackRow {
  readonly label: string;
  readonly total: number;
  readonly segments: readonly Segment[];
  readonly onClick?: () => void;
}

/** 100 % stacked horizontal bars with a 0–100 % axis; the total at the end of each row. */
export function stackedBars(rows: readonly StackRow[], o: { readonly label: string; readonly showValues?: boolean } = { label: 'Chart' }): HTMLElement {
  const list = h('div', { class: 'stack-list', role: 'list', 'aria-label': o.label }, rows.map((row) => {
    const bar = h('div', { class: 'stack-bar' }, row.total === 0 ? h('span', { class: 'stack-empty' }) : row.segments.filter((x) => x.count > 0).map((x) => {
      const w = (x.count / row.total) * 100;
      return h('span', { class: ['stack-seg', `fill-${x.cls}`], style: `width:${w}%`, title: `${x.label}: ${pct(x.rate)} (${count(x.count)} of ${count(row.total)})` },
        w >= 11 ? h('span', { class: 'seg-text' }, o.showValues ? pct(x.rate, 0) : x.key) : null);
    }));
    const labelEl = row.onClick
      ? h('button', { type: 'button', class: 'stack-label link-like', on: { click: row.onClick } }, row.label)
      : h('span', { class: 'stack-label' }, row.label);
    const summary = row.segments.filter((x) => x.count > 0).map((x) => `${x.label} ${pct(x.rate)}`).join(', ');
    return h('div', { class: ['stack-row', row.total === 0 && 'is-zero'], role: 'listitem', 'aria-label': `${row.label}: ${count(row.total)} submittals. ${summary}` },
      labelEl, bar, h('span', { class: 'stack-total' }, count(row.total)));
  }));
  const axis = h('div', { class: 'stack-axis', 'aria-hidden': 'true' }, h('span'), h('div', { class: 'axis-ticks' }, ['0%', '25%', '50%', '75%', '100%'].map((t) => h('span', null, t))), h('span'));
  return h('div', { class: 'stack' }, list, axis);
}

export interface ProgressPoint {
  readonly month: string;
  readonly submitted: number;
  readonly approved: number;
  readonly cumulativeApprovalRate: Rate;
  /** Closed (frozen) month vs live current month. */
  readonly live?: boolean;
}

/** Whole-number axis: the smallest 1-2-5 step that covers `n` in at most 5 ticks. */
function niceAxis(n: number): { max: number; step: number } {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => s * 5 >= n) ?? Math.ceil(n / 5);
  return { max: Math.max(step, Math.ceil(n / step) * step), step };
}

/** Monthly progress: grouped bars (submitted / approved) over a cumulative approval % line. */
export function progressChart(points: readonly ProgressPoint[]): HTMLElement {
  const W = 760, H1 = 190, H2 = 120, L = 34, Rm = 12, gapY = 34;
  const { max, step } = niceAxis(Math.max(1, ...points.map((p) => Math.max(p.submitted, p.approved))));
  const slot = (W - L - Rm) / Math.max(1, points.length);
  const bw = Math.min(16, slot / 3.2);
  const y1 = (v: number) => 28 + (H1 - 28) * (1 - v / max);
  const top2 = H1 + gapY;
  const y2 = (r: number) => top2 + 8 + (H2 - 16) * (1 - r);
  const grid: SVGElement[] = [];
  for (let v = 0; v <= max; v += step) {
    grid.push(s('line', { x1: L, x2: W - Rm, y1: y1(v), y2: y1(v), class: 'grid-line' }), s('text', { x: L - 6, y: y1(v) + 4, class: 'axis-text', 'text-anchor': 'end' }, String(Math.round(v))));
  }
  for (const r of [0, 0.5, 1]) grid.push(s('line', { x1: L, x2: W - Rm, y1: y2(r), y2: y2(r), class: 'grid-line' }), s('text', { x: L - 6, y: y2(r) + 4, class: 'axis-text', 'text-anchor': 'end' }, `${r * 100}%`));
  const bars = points.flatMap((p, i) => {
    const x = L + slot * i + slot / 2;
    return [
      s('rect', { x: x - bw - 1, y: y1(p.submitted), width: bw, height: Math.max(0, H1 - y1(p.submitted)), rx: 3, class: 'bar-submitted' }, s('title', null, `${monthShort(p.month)}: ${p.submitted} submitted`)),
      s('rect', { x: x + 1, y: y1(p.approved), width: bw, height: Math.max(0, H1 - y1(p.approved)), rx: 3, class: 'bar-approved' }, s('title', null, `${monthShort(p.month)}: ${p.approved} approved`)),
      s('text', { x, y: H1 + 16, class: 'axis-text', 'text-anchor': 'middle' }, monthShort(p.month)),
    ];
  });
  const pts = points.map((p, i) => ({ x: L + slot * i + slot / 2, r: p.cumulativeApprovalRate, p }));
  const drawn = pts.filter((q) => q.r !== null);
  const path = drawn.map((q, i) => `${i === 0 ? 'M' : 'L'}${q.x.toFixed(1)},${y2(q.r ?? 0).toFixed(1)}`).join(' ');
  const last = drawn[drawn.length - 1];
  const line = [
    s('path', { d: path, class: 'line-cum' }),
    ...drawn.map((q) => s('circle', { cx: q.x, cy: y2(q.r ?? 0), r: 3.5, class: 'dot-cum' }, s('title', null, `${monthShort(q.p.month)}: cumulative approval ${pct(q.r)}`))),
    last ? s('text', { x: last.x, y: y2(last.r ?? 0) - 9, class: 'value-text', 'text-anchor': 'end' }, pct(last.r)) : null,
  ];
  const svg = s('svg', { viewBox: `0 0 ${W} ${top2 + H2 + 4}`, class: 'progress-svg', role: 'img', 'aria-label': 'Monthly progress: submitted and approved per month, cumulative approval rate' },
    s('text', { x: 0, y: 8, class: 'axis-title' }, 'Submitted and approved per month'),
    s('text', { x: 0, y: top2 - 2, class: 'axis-title' }, 'Cumulative approval'),
    ...grid, ...bars, ...line);
  return h('div', { class: 'chart-scroll' }, svg);
}

/** Rejection rate per project against the target (dashed line). */
export function targetBars(rows: readonly { readonly label: string; readonly rate: Rate; readonly target: number | null }[], target: number | null): HTMLElement {
  const max = Math.max(0.12, ...rows.map((r) => r.rate ?? 0), target ?? 0) * 1.15;
  const list = h('div', { class: 'target-list' }, rows.map((r) =>
    h('div', { class: 'target-row' },
      h('span', { class: 'target-label' }, r.label),
      h('div', { class: 'target-track' },
        h('span', { class: ['target-fill', r.rate !== null && r.target !== null && r.rate >= r.target && 'over'], style: `width:${((r.rate ?? 0) / max) * 100}%` }),
        r.target !== null ? h('span', { class: 'target-mark', style: `left:${(r.target / max) * 100}%`, title: `Target ${pct(r.target, 0)}` }) : null),
      h('span', { class: 'target-value' }, pct(r.rate)))));
  return h('div', { class: 'target' }, target !== null ? h('p', { class: 'target-legend' }, h('span', { class: 'dash' }), `${pct(target, 0)} target`) : null, list);
}

/** Small trend line (KPI band), no axes. */
export function sparkline(values: readonly (number | null)[], label: string): SVGSVGElement {
  const W = 120, H = 32;
  const vals = values.map((v) => v ?? 0);
  const max = Math.max(0.0001, ...vals), min = Math.min(...vals);
  const x = (i: number) => (i / Math.max(1, vals.length - 1)) * (W - 6) + 3;
  const y = (v: number) => H - 4 - ((v - min) / Math.max(0.0001, max - min)) * (H - 8);
  const d = vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const lastV = vals[vals.length - 1] ?? 0;
  return s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'sparkline', role: 'img', 'aria-label': label },
    s('path', { d, class: 'spark-path' }), s('circle', { cx: x(vals.length - 1), cy: y(lastV), r: 2.5, class: 'spark-dot' }));
}

/** Chart / table switch for a card: returns the two icon buttons and the swapping body. */
export function chartOrTable(chart: () => Node, table: () => Node, label: string): { actions: HTMLElement; body: HTMLElement } {
  const body = h('div', { class: 'chart-body' }, chart());
  const mk = (mode: 'chart' | 'table') => h('button', { type: 'button', class: ['icon-toggle', mode === 'chart' && 'on'], 'aria-pressed': String(mode === 'chart'), 'aria-label': `${label}: show as ${mode}`, title: `Show as ${mode}` }, icon(mode, 16));
  const bChart = mk('chart'), bTable = mk('table');
  const set = (mode: 'chart' | 'table') => {
    body.replaceChildren(mode === 'chart' ? chart() : table());
    bChart.classList.toggle('on', mode === 'chart'); bChart.setAttribute('aria-pressed', String(mode === 'chart'));
    bTable.classList.toggle('on', mode === 'table'); bTable.setAttribute('aria-pressed', String(mode === 'table'));
  };
  bChart.addEventListener('click', () => set('chart'));
  bTable.addEventListener('click', () => set('table'));
  return { actions: h('div', { class: 'icon-toggles' }, bChart, bTable), body };
}
