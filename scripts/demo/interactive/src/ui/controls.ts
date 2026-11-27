/** Buttons, segmented control, select, search field, checkbox and text fields. */
import { h, icon, uid, type Child } from '../core/dom';
import type { IconName } from '../core/icons';

export interface ButtonOptions {
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  readonly icon?: IconName;
  /** For icon-only buttons: the accessible name (also the tooltip). */
  readonly label?: string;
  readonly onClick?: (event: MouseEvent) => void;
  readonly disabled?: boolean;
  readonly size?: 'sm' | 'md';
  readonly type?: 'button' | 'submit';
}

export function button(text: string | null, o: ButtonOptions = {}): HTMLButtonElement {
  const onlyIcon = text === null;
  return h(
    'button',
    {
      type: o.type ?? 'button',
      class: ['btn', `btn-${o.variant ?? 'secondary'}`, o.size === 'sm' && 'btn-sm', onlyIcon && 'btn-icon'],
      'aria-label': onlyIcon ? (o.label ?? null) : null,
      title: o.label ?? null,
      disabled: o.disabled === true,
      on: o.onClick ? { click: o.onClick } : undefined,
    },
    o.icon ? icon(o.icon, o.size === 'sm' ? 16 : 18) : null,
    text,
  );
}

export interface Option<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly disabled?: boolean;
}

/** Segmented control (radio group): Shop Drawings | Materials | As Built. Arrow keys move the choice. */
export function segmented<T extends string>(o: {
  readonly label: string;
  readonly options: readonly Option<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}): HTMLElement {
  const group = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': o.label });
  const buttons = o.options.map((opt) =>
    h(
      'button',
      {
        type: 'button',
        role: 'radio',
        'aria-checked': String(opt.value === o.value),
        tabindex: opt.value === o.value ? '0' : '-1',
        disabled: opt.disabled === true,
        class: ['seg', opt.value === o.value && 'on'],
        on: { click: () => o.onChange(opt.value) },
      },
      opt.label,
    ),
  );
  group.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const enabled = o.options.filter((x) => x.disabled !== true);
    const i = enabled.findIndex((x) => x.value === o.value);
    const next = enabled[(i + (e.key === 'ArrowRight' ? 1 : enabled.length - 1)) % enabled.length];
    if (next !== undefined) o.onChange(next.value);
    e.preventDefault();
  });
  group.append(...buttons);
  return group;
}

/** Labelled native select (keyboard and screen-reader friendly everywhere). */
export function select<T extends string>(o: {
  readonly label: string;
  readonly options: readonly Option<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly hideLabel?: boolean;
}): HTMLElement {
  const id = uid('sel');
  const el = h(
    'select',
    { id, name: o.label, class: 'field select', on: { change: () => o.onChange(el.value as T) } },
    o.options.map((opt) =>
      h('option', { value: opt.value, selected: opt.value === o.value, disabled: opt.disabled === true }, opt.label),
    ),
  );
  el.value = o.value;
  return h(
    'div',
    { class: 'field-wrap' },
    h('label', { for: id, class: ['field-label', o.hideLabel && 'sr-only'] }, o.label),
    h('div', { class: 'select-box' }, el, icon('chevron-down', 16)),
  );
}

/** Search box; `onInput` fires as the user types (debounced 120 ms). */
export function searchField(o: {
  readonly label: string;
  readonly value?: string;
  readonly placeholder?: string;
  readonly onInput: (value: string) => void;
}): HTMLElement {
  const id = uid('q');
  let timer = 0;
  const input = h('input', {
    id,
    name: o.label,
    type: 'search',
    class: 'field input',
    value: o.value ?? '',
    placeholder: o.placeholder ?? 'Search',
    autocomplete: 'off',
    on: {
      input: () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => o.onInput(input.value), 120);
      },
    },
  });
  return h(
    'div',
    { class: 'field-wrap' },
    h('label', { for: id, class: 'field-label sr-only' }, o.label),
    h('div', { class: 'search-box' }, icon('search', 16), input),
  );
}

/** Labelled text input, textarea or date. Returns the wrapper and the control. */
export function textField(o: {
  readonly label: string;
  readonly value?: string;
  readonly kind?: 'text' | 'textarea' | 'date' | 'email' | 'number';
  readonly required?: boolean;
  readonly placeholder?: string;
  readonly hint?: string;
}): { wrap: HTMLElement; control: HTMLInputElement | HTMLTextAreaElement } {
  const id = uid('f');
  const control =
    o.kind === 'textarea'
      ? h('textarea', { id, class: 'field input textarea', rows: '4', required: o.required === true, placeholder: o.placeholder ?? null })
      : h('input', { id, type: o.kind ?? 'text', class: 'field input', required: o.required === true, placeholder: o.placeholder ?? null });
  control.value = o.value ?? '';
  const wrap = h(
    'div',
    { class: 'field-wrap' },
    h('label', { for: id, class: 'field-label' }, o.label, o.required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
    control,
    o.hint ? h('p', { class: 'field-hint' }, o.hint) : null,
  );
  return { wrap, control };
}

export function checkbox(o: { readonly label: Child; readonly checked: boolean; readonly onChange: (v: boolean) => void }): HTMLElement {
  const id = uid('cb');
  const input = h('input', { id, type: 'checkbox', checked: o.checked, on: { change: () => o.onChange(input.checked) } });
  return h('label', { class: 'checkbox', for: id }, input, h('span', null, o.label));
}

/** A row of filters that wraps on small screens. */
export const toolbar = (...children: Child[]): HTMLElement => h('div', { class: 'toolbar' }, ...children);
