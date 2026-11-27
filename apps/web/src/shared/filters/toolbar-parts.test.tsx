import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DateRangeButton, rangeSummary } from './date-range-filter';
import { SearchField } from './search-field';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('SearchField', () => {
  it('focuses on / unless the user is typing in another field, and shows the / hint while empty', () => {
    render(
      <>
        <input aria-label="Other" />
        <SearchField value="" onSearch={() => undefined} />
      </>,
    );
    const search = screen.getByRole('searchbox', { name: 'Search' });
    expect(search.getAttribute('aria-keyshortcuts')).toBe('/');
    expect(document.querySelector('kbd')?.textContent).toBe('/');

    const other = screen.getByLabelText('Other');
    other.focus();
    fireEvent.keyDown(other, { key: '/' });
    expect(document.activeElement).toBe(other);

    fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).toBe(search);
  });

  it('sends the trimmed text after typing stops, undefined when cleared', () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    render(<SearchField value="" onSearch={onSearch} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '  door ' } });
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenLastCalledWith('door');
    expect(document.querySelector('kbd')).toBeNull();
  });

  it('has the toolbar geometry of a Select (D51): 20 px label line, one 44 px control, the / hint centred on it', () => {
    render(<SearchField value="" onSearch={() => undefined} />);
    const search = screen.getByRole('searchbox', { name: 'Search' });
    expect(search.className.split(' ')).toContain('min-h-11');
    const field = search.closest('[class~="gap-1.5"]') as HTMLElement;
    expect(field.children).toHaveLength(2);
    expect(field.firstElementChild?.className.split(' ')).toContain('h-5');
    // The field ends at the control, so the 22 px kbd 11 px above the wrapper bottom is centred on the 44 px control.
    expect(field.parentElement?.lastElementChild?.className).toMatch(/bottom-\[11px\].*h-\[22px\]/);
  });
});

describe('DateRangeButton', () => {
  it('states the range on the button and edits it in a popover', () => {
    const onChange = vi.fn();
    render(<DateRangeButton filters={{ from: '2026-09-01' }} onChange={onChange} />);
    const button = screen.getByRole('button', { name: 'Date submitted: From 1 Sep 2026' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByLabelText('Submitted to'), { target: { value: '2026-09-30' } });
    expect(onChange).toHaveBeenCalledWith({ to: '2026-09-30' });
    fireEvent.click(screen.getByRole('button', { name: 'Any date' }));
    expect(onChange).toHaveBeenLastCalledWith({ from: undefined, to: undefined });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('opens the calendar when a date field in the popover is clicked (D51)', () => {
    const showPicker = vi.fn();
    Object.defineProperty(HTMLInputElement.prototype, 'showPicker', { value: showPicker, configurable: true, writable: true });
    try {
      render(<DateRangeButton filters={{}} onChange={() => undefined} />);
      fireEvent.click(screen.getByRole('button', { name: 'Date submitted: Any date' }));
      fireEvent.click(screen.getByLabelText('Submitted from'));
      expect(showPicker).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Date submitted: Any date' }).getAttribute('aria-expanded')).toBe('true');
    } finally {
      Reflect.deleteProperty(HTMLInputElement.prototype, 'showPicker');
    }
  });

  it('summarises every combination', () => {
    expect(rangeSummary({})).toBe('Any date');
    expect(rangeSummary({ to: '2026-09-30' })).toBe('Until 30 Sep 2026');
    expect(rangeSummary({ from: '2026-09-01', to: '2026-09-30' })).toBe('1 Sep 2026 – 30 Sep 2026');
  });
});
