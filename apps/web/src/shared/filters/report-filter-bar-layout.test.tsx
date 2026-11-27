import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReportFilterBar, type ReportFilterBarProps } from './report-filter-bar';
import { SearchField } from './search-field';
import { renderScreen } from './test-utils';

afterEach(cleanup);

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

  it('sizes the Log segments equally by default (content fit only where a screen asks, e.g. the Register)', () => {
    renderBar();
    expect(screen.getByRole('radiogroup', { name: 'Log' }).dataset.fit).toBeUndefined();
    cleanup();
    renderBar({ logFit: 'content' });
    expect(screen.getByRole('radiogroup', { name: 'Log' }).dataset.fit).toBe('content');
  });

  it('puts every row control on one 20 px label line and a 44 px control line (Filters too)', () => {
    renderBar();
    const filters = screen.getByRole('button', { name: /Filters/ });
    expect(classes(filters)).toContain('min-h-11');
    const date = screen.getByRole('button', { name: /^Date submitted: / });
    expect(classes(date)).toContain('min-h-11');
    for (const line of [date.previousElementSibling, screen.getByRole('radiogroup', { name: 'Log' }).previousElementSibling]) {
      expect(classes(line)).toContain('h-5');
      const text = classes(line).includes('text-caption') ? line : line?.querySelector('.text-caption');
      expect(classes(text)).toEqual(expect.arrayContaining(['text-caption', 'leading-5', 'font-medium']));
    }
  });
});
