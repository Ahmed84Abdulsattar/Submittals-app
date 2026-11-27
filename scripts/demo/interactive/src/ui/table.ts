/**
 * Data table with sort (click a header), optional search, pagination and row activation (click / Enter).
 * Rows are plain objects; columns say how to render and how to sort. Below 720 px the table scrolls sideways
 * inside its card (the first column stays visible).
 */
import { h, icon, type Child } from '../core/dom';
import { button } from './controls';
import { emptyState } from './layout';

export interface Column<T> {
  readonly key: string;
  readonly label: string;
  readonly render: (row: T) => Child;
  /** Sort value; omit to make the column not sortable. */
  readonly sort?: (row: T) => string | number | null;
  readonly align?: 'start' | 'end' | 'center';
  /** CSS width, e.g. '8rem'. */
  readonly width?: string;
  /** Hidden below 720 px. */
  readonly optional?: boolean;
}

export interface TableOptions<T> {
  readonly columns: readonly Column<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly pageSize?: number;
  readonly onRowClick?: (row: T, index: number, visible: readonly T[]) => void;
  readonly initialSort?: { readonly key: string; readonly dir: 'asc' | 'desc' };
  readonly empty?: { readonly title: string; readonly text?: string };
  readonly caption?: string;
  /** Called when sort or page changes (to keep it in the URL). */
  readonly onState?: (state: TableState) => void;
  readonly initialPage?: number;
  /** Highlight a row (the one open in the drawer). */
  readonly selectedKey?: string | null;
  readonly dense?: boolean;
}

export interface TableState {
  sortKey: string | null;
  dir: 'asc' | 'desc';
  page: number;
}

export interface TableHandle<T> {
  readonly el: HTMLElement;
  /** The rows in their current sorted order (all pages). */
  sorted(): readonly T[];
  setSelected(key: string | null): void;
}

function compare(a: string | number | null, b: string | number | null): number {
  if (a === b) return 0;
  if (a === null || a === '') return 1;
  if (b === null || b === '') return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
}

export function dataTable<T>(o: TableOptions<T>): TableHandle<T> {
  const state: TableState = { sortKey: o.initialSort?.key ?? null, dir: o.initialSort?.dir ?? 'asc', page: o.initialPage ?? 0 };
  const pageSize = o.pageSize ?? 25;
  let selected = o.selectedKey ?? null;
  const wrap = h('div', { class: ['table-wrap', o.dense && 'dense'] });

  const sortedRows = (): T[] => {
    const col = o.columns.find((c) => c.key === state.sortKey);
    if (!col?.sort) return [...o.rows];
    const pick = col.sort;
    const out = [...o.rows].sort((a, b) => compare(pick(a), pick(b)));
    return state.dir === 'desc' ? out.reverse() : out;
  };

  const headCell = (c: Column<T>): HTMLElement => {
    const active = state.sortKey === c.key;
    const aria = active ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    const content = c.sort
      ? h('button', { type: 'button', class: 'th-sort', on: { click: () => { state.dir = active && state.dir === 'asc' ? 'desc' : 'asc'; state.sortKey = c.key; state.page = 0; render(); } } },
          c.label, icon(active ? (state.dir === 'asc' ? 'sort-up' : 'sort-down') : 'sort', 14))
      : c.label;
    return h('th', { scope: 'col', class: [`al-${c.align ?? 'start'}`, c.optional && 'opt'], style: c.width ? `width:${c.width}` : undefined, 'aria-sort': c.sort ? aria : null }, content);
  };

  function render(): void {
    const rows = sortedRows();
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    state.page = Math.min(state.page, pages - 1);
    const start = state.page * pageSize;
    const visible = rows.slice(start, start + pageSize);
    o.onState?.({ ...state });
    if (rows.length === 0) {
      wrap.replaceChildren(emptyState({ title: o.empty?.title ?? 'Nothing to show', text: o.empty?.text ?? 'Try another filter or clear the search.' }));
      return;
    }
    const body = h('tbody', null, visible.map((row, i) => {
      const key = o.rowKey(row);
      const tr = h('tr', { class: [o.onRowClick && 'clickable', key === selected && 'selected'], dataset: { key } },
        o.columns.map((c) => h('td', { class: [`al-${c.align ?? 'start'}`, c.optional && 'opt'] }, c.render(row))));
      if (o.onRowClick) {
        tr.tabIndex = 0;
        tr.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('a,button,input,select')) return;
          o.onRowClick?.(row, start + i, rows);
        });
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') o.onRowClick?.(row, start + i, rows); });
      }
      return tr;
    }));
    const table = h('table', { class: 'table' },
      o.caption ? h('caption', { class: 'sr-only' }, o.caption) : null,
      h('thead', { class: 'ui-thead' }, h('tr', null, o.columns.map(headCell))),
      body);
    const pager = pages > 1
      ? h('nav', { class: 'pager', 'aria-label': 'Pages' },
          h('span', { class: 'pager-info' }, `${start + 1}–${Math.min(start + pageSize, rows.length)} of ${rows.length}`),
          button(null, { icon: 'chevron-left', label: 'Previous page', size: 'sm', disabled: state.page === 0, onClick: () => { state.page -= 1; render(); } }),
          h('span', { class: 'pager-page' }, `Page ${state.page + 1} of ${pages}`),
          button(null, { icon: 'chevron-right', label: 'Next page', size: 'sm', disabled: state.page >= pages - 1, onClick: () => { state.page += 1; render(); } }))
      : h('p', { class: 'pager-info solo' }, `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`);
    wrap.replaceChildren(h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': o.caption ?? 'Table' }, table), pager);
  }

  render();
  return {
    el: wrap,
    sorted: () => sortedRows(),
    setSelected: (key) => {
      selected = key;
      for (const tr of wrap.querySelectorAll('tbody tr')) tr.classList.toggle('selected', tr.getAttribute('data-key') === key);
      // The open row may be on another page: jump there.
      const rows = sortedRows();
      const idx = rows.findIndex((r) => o.rowKey(r) === key);
      if (idx >= 0 && Math.floor(idx / pageSize) !== state.page) {
        state.page = Math.floor(idx / pageSize);
        render();
      }
      wrap.querySelector('tbody tr.selected')?.scrollIntoView({ block: 'nearest' });
    },
  };
}
