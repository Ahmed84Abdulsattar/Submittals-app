import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReportFilterBar, type ReportFilterBarProps } from './report-filter-bar';
import { SearchField } from './search-field';
import { filterOptions, renderScreen } from './test-utils';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** D53 toolbar row geometry (audit 2026-11-23, toolbar findings 2, 4 and 5). */
function renderBar(extra: Partial<ReportFilterBarProps> = {}) {
  return renderScreen(
    <ReportFilterBar
      filters={{ logType: 'SD' }}
      options={undefined}
      onChange={() => undefined}
      onClear={() => undefined}
      fields={['logType', 'dateRange']}
      {...extra}
    />,
    {},
  );
}

const end = () => document.querySelector('[data-filter-end]') as HTMLElement;
const classes = (el: Element | null | undefined) => el?.className.split(/\s+/) ?? [];

describe('ReportFilterBar row (D53)', () => {
  it('sticks from 1024 px only, never on a phone, and not on a page with the scope bar (only that bar sticks)', () => {
    renderBar();
    const row = screen.getByRole('group', { name: 'Filters' });
    expect(classes(row)).toEqual(expect.arrayContaining(['lg:sticky', 'lg:top-0', 'lg:in-data-scoped:static']));
    expect(classes(row)).not.toContain('sticky');
    expect(classes(row).some((c) => c.startsWith('lg:in-data-scoped:top'))).toBe(false);
  });

  it('keeps Filters right after the last control when the row has no search (no lone button at the far edge)', () => {
    renderBar();
    expect(end().dataset.filterEnd).toBe('after');
    expect(classes(end())).not.toContain('ms-auto');
  });

  it('keeps the search and Filters in one end group that takes the free width and wraps as a unit (no orphan)', () => {
    renderBar({ search: <SearchField value="" onSearch={() => undefined} /> });
    expect(end().dataset.filterEnd).toBe('grow');
    // min-w-min (not a fixed 20 rem): the group drops to its own line instead of pushing the page past 1440 px (D54).
    expect(classes(end())).toEqual(expect.arrayContaining(['flex-1', 'min-w-min', 'basis-80', 'sm:flex-nowrap']));
    expect(end().contains(screen.getByRole('searchbox'))).toBe(true);
    expect(end().contains(screen.getByRole('button', { name: /Filters/ }))).toBe(true);
    expect(end().firstElementChild?.contains(screen.getByRole('searchbox'))).toBe(true);
    // The search keeps a 12 rem floor, so the placeholder is never cut to "Searc…" (second critique pass).
    expect(classes(document.querySelector('[data-search-field]'))).toEqual(expect.arrayContaining(['min-w-48', 'flex-1']));
  });

  it('sizes the Log segments to their labels by default, so the row stays one line on a laptop', () => {
    renderBar();
    expect(screen.getByRole('radiogroup', { name: 'Log' }).dataset.fit).toBe('content');
    cleanup();
    renderBar({ logFit: 'equal' });
    expect(screen.getByRole('radiogroup', { name: 'Log' }).dataset.fit).toBeUndefined();
  });

  it('on a laptop, a row that holds the search keeps its dates behind Filters and counts them there', () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media.includes('max-width: 1535px'),
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderBar({ filters: { logType: 'SD', from: '2026-09-01' }, search: <SearchField value="" onSearch={() => undefined} /> });
    const toggle = screen.getByRole('button', { name: /Filters/ });
    expect(toggle.textContent).toContain('1');
    expect(screen.queryByRole('button', { name: /^Date submitted: / })).toBeNull();
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(panel?.contains(screen.getByLabelText('Submitted from'))).toBe(true);
    cleanup();
    // Without a search the row has the room: the dates stay one button in the row.
    renderBar();
    expect(screen.getByRole('button', { name: /^Date submitted: / })).toBeTruthy();
  });

  it('puts every row control on one 20 px label line of 14 px text and a 44 px control line (Filters too)', () => {
    renderBar();
    const filters = screen.getByRole('button', { name: /Filters/ });
    expect(classes(filters)).toContain('min-h-11');
    const date = screen.getByRole('button', { name: /^Date submitted: / });
    expect(classes(date)).toContain('min-h-11');
    for (const line of [date.previousElementSibling, screen.getByRole('radiogroup', { name: 'Log' }).previousElementSibling]) {
      expect(classes(line)).toContain('h-5');
      const text = classes(line).includes('text-sm') ? line : line?.querySelector('.text-sm');
      expect(classes(text)).toEqual(expect.arrayContaining(['text-sm', 'leading-5', 'font-medium']));
    }
  });

  it('keeps the Log switch in the row on a phone (full width, compact labels) and moves only the dates to the panel', () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media.includes('max-width: 639px'),
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderBar();
    const toggle = screen.getByRole('button', { name: /Filters/ });
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    const log = screen.getByRole('radiogroup', { name: 'Log' });
    expect(panel?.contains(log)).toBe(false);
    expect(log.dataset.fit).toBe('content');
    expect(panel?.contains(screen.getByLabelText('Submitted from'))).toBe(true);
    expect(screen.queryByRole('button', { name: /^Date submitted: / })).toBeNull();
  });

  it('shows a list still on its way as loading, and an empty loaded list as having nothing to choose', () => {
    renderBar({ fields: ['discipline'], optionsLoading: true });
    fireEvent.click(screen.getByRole('button', { name: /Filters/ }));
    const discipline = () => screen.getByRole('combobox', { name: /^Discipline/ });
    expect(discipline().getAttribute('aria-busy')).toBe('true');
    cleanup();
    renderBar({ fields: ['discipline'], options: { ...filterOptions, disciplines: [] }, optionsLoading: false });
    fireEvent.click(screen.getByRole('button', { name: /Filters/ }));
    expect(discipline().getAttribute('aria-busy')).toBeNull();
  });
});
