/**
 * Tiny DOM helpers (no framework). `h('div', { class: 'x', on: { click } }, 'text', child)` builds an element.
 * Text children are always set as text (never innerHTML), so sample data can never inject markup.
 */
import { ICONS, type IconName } from './icons';

export type Child = Node | string | number | null | undefined | false | readonly Child[];

export interface Props {
  class?: string | readonly (string | false | null | undefined)[];
  style?: string;
  on?: { [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void };
  dataset?: Record<string, string>;
  /** Any other attribute: string values are set, `true` sets an empty attribute, false / null / undefined are skipped. */
  [attr: string]: unknown;
}

function className(value: Props['class']): string {
  if (value === undefined) return '';
  return typeof value === 'string' ? value : value.filter(Boolean).join(' ');
}

export function append(parent: Node, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(parent, ...(child as Child[]));
    else if (child instanceof Node) parent.appendChild(child);
    else parent.appendChild(document.createTextNode(String(child)));
  }
}

function applyProps(el: Element, props: Props | null | undefined): void {
  if (!props) return;
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') {
      const c = className(value as Props['class']);
      if (c) el.setAttribute('class', c);
    } else if (key === 'on') {
      for (const [type, fn] of Object.entries(value as Record<string, EventListener>))
        el.addEventListener(type, fn);
    } else if (key === 'dataset') {
      for (const [k, v] of Object.entries(value as Record<string, string>)) el.setAttribute(`data-${k}`, v);
    } else if (key === 'value' && 'value' in el) {
      (el as HTMLInputElement).value = String(value);
    } else if (key === 'checked' && 'checked' in el) {
      (el as HTMLInputElement).checked = value === true;
    } else {
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  applyProps(el, props);
  append(el, ...children);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** SVG element; attribute names as in SVG (`stroke-width`, `viewBox`). */
export function s<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number | null | undefined | false> | null,
  ...children: (SVGElement | string | null | undefined | false)[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    el.setAttribute(k === 'className' ? 'class' : k, String(v));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return el;
}

/** Stroke icon (24 x 24 grid). Pass `label` when the icon is the only content of a control. */
export function icon(name: IconName, size = 20, label?: string): SVGSVGElement {
  const svg = s(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: 'ui-icon',
      role: label ? 'img' : null,
      'aria-label': label ?? null,
      'aria-hidden': label ? null : 'true',
      focusable: 'false',
    },
    s('path', { d: ICONS[name] }),
  );
  return svg;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Replaces the content of `el` with `children`. */
export function mount(el: Element, ...children: Child[]): void {
  clear(el);
  append(el, ...children);
}

let idCounter = 0;
/** Unique id for aria wiring (`aria-controls`, `aria-labelledby`). */
export const uid = (prefix = 'ui'): string => `${prefix}-${(idCounter += 1).toString(36)}`;

/** A key that finds "the same control" again after a re-render: id, name, or the radio group's label. */
function focusKey(el: Element | null): string | null {
  if (!(el instanceof HTMLElement)) return null;
  const group = el.closest('[role="radiogroup"]');
  if (group) return `radiogroup:${group.getAttribute('aria-label') ?? ''}`;
  const fk = el.getAttribute('data-fk') ?? el.getAttribute('name') ?? el.getAttribute('aria-label');
  return fk ? `fk:${fk}` : null;
}

/** Runs a re-render of `root` and puts the keyboard focus back on the matching control. */
export function keepFocus(root: Element, run: () => void): void {
  const key = root.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  run();
  if (key === null) return;
  const [kind, value = ''] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const css = (v: string) => CSS.escape(v);
  const target =
    kind === 'radiogroup'
      ? root.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${css(value)}"] [aria-checked="true"]`)
      : root.querySelector<HTMLElement>(`[data-fk="${css(value)}"],[name="${css(value)}"],[aria-label="${css(value)}"]`);
  target?.focus();
}
