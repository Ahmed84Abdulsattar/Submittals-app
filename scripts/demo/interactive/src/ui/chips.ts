/** Status chips (one colour per letter, light + dark), tone pills and small badges. */
import type { Status } from '@innovo/domain';
import { h, icon } from '../core/dom';
import type { IconName } from '../core/icons';
import { STATUS_META } from '../core/format';

/** Solid round status mark with the letter: A B C D E TR UR NS. `title` gives the meaning on hover. */
export function statusChip(status: Status | null, size: 'sm' | 'md' = 'md'): HTMLElement {
  if (status === null) return h('span', { class: 'chip-status chip-none', title: 'Not counted' }, '–');
  const meta = STATUS_META[status];
  return h(
    'span',
    { class: ['chip-status', `s-${meta.cls}`, size === 'sm' && 'chip-sm'], title: `${status}: ${meta.label}` },
    status,
  );
}

/** Chip + meaning text ("B Approved as noted"), for drawers and detail views. */
export function statusWithLabel(status: Status | null): HTMLElement {
  return h(
    'span',
    { class: 'status-label' },
    statusChip(status, 'sm'),
    h('span', null, status === null ? 'Not counted' : STATUS_META[status].label),
  );
}

export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'danger' | 'accent';

/** Rounded pill with optional icon, e.g. "Sample data · not live", issue status, user role. */
export function pill(text: string, tone: Tone = 'neutral', iconName?: IconName): HTMLElement {
  return h('span', { class: ['pill', `tone-${tone}`] }, iconName ? icon(iconName, 14) : null, text);
}

/** Revision state letter L / S / X as a small square tag. */
export function revisionTag(state: 'L' | 'S' | 'X'): HTMLElement {
  const title = { L: 'Latest revision', S: 'Superseded', X: 'Terminated' }[state];
  return h('span', { class: ['rev-tag', `rev-${state.toLowerCase()}`], title }, state);
}

/** Small uppercase overline tag used on banners ("ALL PROJECTS", "OCTOBER 2026"). */
export function overline(text: string, accent = false): HTMLElement {
  return h('span', { class: ['overline-tag', accent && 'accent'] }, text);
}
