import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatePicker, openDatePicker } from './date-picker';

/** jsdom has no showPicker: install a spy on the prototype for the D51 tests. */
function stubShowPicker() {
  const spy = vi.fn();
  Object.defineProperty(HTMLInputElement.prototype, 'showPicker', { value: spy, configurable: true, writable: true });
  return spy;
}

afterEach(() => {
  Reflect.deleteProperty(HTMLInputElement.prototype, 'showPicker');
});

describe('DatePicker', () => {
  it('renders a labelled native date input', () => {
    render(<DatePicker label="Submitted on" defaultValue="2026-09-15" />);
    const input = screen.getByLabelText('Submitted on');
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveValue('2026-09-15');
  });

  it('reports the ISO date string and an empty string when cleared', () => {
    const onChange = vi.fn();
    render(<DatePicker label="Submitted on" onChange={onChange} />);
    const input = screen.getByLabelText('Submitted on');
    fireEvent.change(input, { target: { value: '2026-10-01' } });
    expect(onChange).toHaveBeenLastCalledWith('2026-10-01');
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('keeps the whole field at least 11 rem wide and unshrinkable so dd/mm/yyyy and the button fit', () => {
    render(<DatePicker label="From" />);
    const wrapper = screen.getByLabelText('From').parentElement?.parentElement as HTMLElement;
    expect(wrapper.className).toMatch(/(^| )min-w-44( |$)/);
    expect(wrapper.className).toMatch(/(^| )shrink-0( |$)/);
    expect(screen.getByLabelText('From').className).toMatch(/(^| )pe-11( |$)/);
  });
});

describe('DatePicker opens the calendar (D51)', () => {
  it('opens the calendar on a click anywhere in the field, which reads as a button', () => {
    const showPicker = stubShowPicker();
    render(<DatePicker label="Due" />);
    const input = screen.getByLabelText('Due');
    expect(input.className).toMatch(/(^| )cursor-pointer( |$)/);
    fireEvent.click(input);
    expect(showPicker).toHaveBeenCalledTimes(1);
  });

  it('has a visible 44 px calendar button that opens the calendar and keeps focus in the field', () => {
    const showPicker = stubShowPicker();
    render(<DatePicker label="Due" />);
    const button = screen.getByRole('button', { name: 'Open calendar' });
    // The wrapper is positioned over the field's end; the button fills it (min 44 px tall). The shared motion classes set
    // `position: relative` on the button, so `absolute` must never sit on the button itself.
    const wrap = button.parentElement as HTMLElement;
    expect(wrap.className).toMatch(/(^| )absolute( |$)/);
    expect(wrap.className).toMatch(/(^| )inset-y-0( |$)/);
    expect(wrap.className).toMatch(/(^| )w-11( |$)/);
    expect(button.className).toMatch(/(^| )size-full( |$)/);
    expect(button.className).toMatch(/(^| )min-h-11( |$)/);
    expect(button.className).not.toMatch(/(^| )absolute( |$)/);
    expect(button).toHaveAttribute('tabindex', '-1');
    expect(fireEvent.mouseDown(button)).toBe(false); // default prevented: the field keeps the focus
    fireEvent.click(button);
    expect(showPicker).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Due')).toHaveFocus();
  });

  it('opens on Enter and Space, while other keys keep typing into the segments', () => {
    const showPicker = stubShowPicker();
    render(<DatePicker label="Due" />);
    const input = screen.getByLabelText('Due');
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
    fireEvent.keyDown(input, { key: ' ' });
    expect(showPicker).toHaveBeenCalledTimes(2);
    expect(fireEvent.keyDown(input, { key: '1' })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'ArrowUp' })).toBe(true);
    expect(showPicker).toHaveBeenCalledTimes(2);
  });

  it('does not open when disabled or read-only, and the button is disabled too', () => {
    const showPicker = stubShowPicker();
    const { rerender } = render(<DatePicker label="Due" disabled />);
    fireEvent.click(screen.getByLabelText('Due'));
    expect(screen.getByRole('button', { name: 'Open calendar' })).toBeDisabled();
    rerender(<DatePicker label="Due" readOnly />);
    fireEvent.click(screen.getByLabelText('Due'));
    expect(showPicker).not.toHaveBeenCalled();
  });

  it('falls back to focusing the field where showPicker is missing or refused', () => {
    render(<DatePicker label="Due" />);
    fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }));
    expect(screen.getByLabelText('Due')).toHaveFocus();
    const refused = vi.fn(() => {
      throw new DOMException('no gesture', 'NotAllowedError');
    });
    Object.defineProperty(HTMLInputElement.prototype, 'showPicker', { value: refused, configurable: true, writable: true });
    expect(() => fireEvent.click(screen.getByLabelText('Due'))).not.toThrow();
    expect(refused).toHaveBeenCalled();
  });

  it('does not hide an error that is not a browser refusal', () => {
    render(<DatePicker label="Due" />);
    Object.defineProperty(HTMLInputElement.prototype, 'showPicker', {
      value: () => {
        throw new TypeError('a bug');
      },
      configurable: true,
      writable: true,
    });
    expect(() => openDatePicker(screen.getByLabelText<HTMLInputElement>('Due'))).toThrow('a bug');
  });

  it('still calls the caller handlers and forwards the ref', () => {
    stubShowPicker();
    const onClick = vi.fn();
    const ref = { current: null as HTMLInputElement | null };
    render(<DatePicker label="Due" ref={ref} onClick={onClick} calendarLabel="Choose due date" />);
    fireEvent.click(screen.getByLabelText('Due'));
    expect(onClick).toHaveBeenCalled();
    expect(ref.current).toBe(screen.getByLabelText('Due'));
    expect(screen.getByRole('button', { name: 'Choose due date' })).toBeInTheDocument();
  });
});
