/** Cards, page heads, KPI band, empty / error states and the definition list. */
import type { Status } from '@innovo/domain';
import { h, icon, type Child } from '../core/dom';
import type { IconName } from '../core/icons';
import { overline, statusChip } from './chips';
import { popover } from './overlays';

export interface CardOptions {
  readonly title?: Child;
  readonly subtitle?: Child;
  /** Right side of the head: buttons, legends. */
  readonly actions?: Child;
  readonly body: Child;
  readonly class?: string;
  /** Plain padded card without a head. */
  readonly flush?: boolean;
}

export function card(o: CardOptions): HTMLElement {
  const head =
    o.title !== undefined
      ? h('header', { class: 'card-head' },
          h('div', { class: 'card-titles' }, h('h2', { class: 'card-title' }, o.title), o.subtitle ? h('p', { class: 'card-sub' }, o.subtitle) : null),
          o.actions ? h('div', { class: 'card-actions' }, o.actions) : null)
      : null;
  return h('section', { class: ['card glass-card', o.flush && 'card-flush', o.class] }, head, h('div', { class: 'card-body' }, o.body));
}

/** Page head on the canvas (not every page has a photo banner): overline, title, lead, actions. */
export function pageHead(o: { readonly eyebrow?: string; readonly title: string; readonly lead?: Child; readonly actions?: Child }): HTMLElement {
  return h('header', { class: 'page-head' },
    h('div', { class: 'page-head-text' },
      o.eyebrow ? h('p', { class: 'eyebrow' }, o.eyebrow) : null,
      h('h1', { class: 'page-title' }, o.title),
      o.lead ? h('p', { class: 'page-lead' }, o.lead) : null),
    o.actions ? h('div', { class: 'page-head-actions' }, o.actions) : null);
}

/** Slate hero band (pages without a photo): overline tags, title, meta line. */
export function hero(o: { readonly tags?: readonly string[]; readonly title: string; readonly meta?: Child; readonly side?: Child }): HTMLElement {
  return h('header', { class: 'hero glass-hero ui-on-dark' },
    rings(),
    h('div', { class: 'hero-text' },
      o.tags?.length ? h('div', { class: 'hero-tags' }, o.tags.map((t, i) => overline(t, i > 0))) : null,
      h('h1', { class: 'hero-title' }, o.title),
      o.meta ? h('p', { class: 'hero-meta' }, o.meta) : null),
    o.side ? h('div', { class: 'hero-side' }, o.side) : null);
}

/** The brand's concentric circles (10 keylines), used once per screen at most. */
export function rings(): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 200');
  svg.setAttribute('class', 'rings');
  svg.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= 10; i += 1) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', '100');
    c.setAttribute('cy', '100');
    c.setAttribute('r', String(i * 9.5));
    svg.append(c);
  }
  return svg;
}

export interface KpiTileSpec {
  readonly label: string;
  /** Big figure: "41.9" (the % sign is added when `percent`), or a count. */
  readonly value: string;
  readonly percent?: boolean;
  /** Secondary text under the figure: "26 of 62". */
  readonly detail?: Child;
  readonly note?: Child;
  readonly statuses?: readonly Status[];
  /** "How is this counted?" popover text. */
  readonly help?: Child;
  readonly lead?: boolean;
  readonly extra?: Child;
  /** The value is a word ("Live"), not a figure: smaller type. */
  readonly word?: boolean;
}

/** The KPI band: one glass strip of tiles, the first one larger (lead). */
export function kpiBand(tiles: readonly KpiTileSpec[]): HTMLElement {
  return h('section', { class: 'kpi-band glass-kpi', 'aria-label': 'Key figures' }, tiles.map(kpiTile));
}

function kpiTile(t: KpiTileSpec): HTMLElement {
  const helpBtn = t.help
    ? h('button', { type: 'button', class: 'kpi-help', 'aria-label': `How is ${t.label} counted?`, 'aria-expanded': 'false' }, icon('info', 16))
    : null;
  helpBtn?.addEventListener('click', () =>
    popover(helpBtn, h('div', { class: 'help-pop' }, h('p', { class: 'help-title' }, 'How is this counted?'), h('div', { class: 'help-text' }, t.help)), {
      label: `How ${t.label} is counted`,
    }),
  );
  return h('div', { class: ['kpi-tile', t.lead && 'kpi-lead'] },
    h('div', { class: 'kpi-label' }, h('span', null, t.label), helpBtn),
    h('div', { class: 'kpi-figure' },
      h('span', { class: ['kpi-value', t.word && 'kpi-word'] }, t.value, t.percent && t.value !== '–' ? h('span', { class: 'kpi-unit' }, '%') : null),
      t.statuses?.length ? h('span', { class: 'kpi-marks' }, t.statuses.map((s) => statusChip(s, 'sm'))) : null),
    t.detail ? h('div', { class: 'kpi-detail' }, t.detail) : null,
    t.note ? h('div', { class: 'kpi-note' }, t.note) : null,
    t.extra ?? null);
}

/** Empty, error or "nothing here" panel with an icon and an optional action. */
export function emptyState(o: { readonly title: string; readonly text?: Child; readonly icon?: IconName; readonly action?: Child; readonly tone?: 'empty' | 'error' }): HTMLElement {
  return h('div', { class: ['empty-state', o.tone === 'error' && 'is-error'], role: o.tone === 'error' ? 'alert' : null },
    h('span', { class: 'empty-icon' }, icon(o.icon ?? (o.tone === 'error' ? 'alert' : 'search'), 24)),
    h('p', { class: 'empty-title' }, o.title),
    o.text ? h('p', { class: 'empty-text' }, o.text) : null,
    o.action ?? null);
}

/** Label / value pairs (drawer Details tab, project facts). */
export function facts(items: readonly (readonly [string, Child])[]): HTMLElement {
  return h('dl', { class: 'facts' }, items.map(([k, v]) => h('div', { class: 'fact' }, h('dt', null, k), h('dd', null, v ?? '–'))));
}

/** Responsive grid of cards: `grid('2-1', a, b)` = two thirds + one third on wide screens, stacked on phones. */
export function grid(layout: '1' | '2' | '3' | '2-1' | '1-2', ...children: Child[]): HTMLElement {
  return h('div', { class: ['grid', `grid-${layout}`] }, ...children);
}

/** Small skeleton block shown while a page builds (pages render synchronously, so mostly for show on slow phones). */
export const skeleton = (lines = 3): HTMLElement =>
  h('div', { class: 'skeleton', 'aria-hidden': 'true' }, Array.from({ length: lines }, () => h('span', { class: 'sk-line' })));
