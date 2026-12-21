import {
  forwardRef,
  useRef,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type Ref,
} from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Field, controlClass, splitFieldProps, type FieldOwnProps } from '../field/field';

type NativeProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'size' | 'onChange' | 'value' | 'defaultValue' | 'min' | 'max'
>;

export interface DatePickerProps extends NativeProps, FieldOwnProps {
  /** ISO calendar date, yyyy-mm-dd, or "" for none. */
  value?: string;
  defaultValue?: string;
  /** Called with an ISO date (yyyy-mm-dd) or "" when cleared. */
  onChange?: (value: string) => void;
  /** Earliest / latest selectable ISO date. */
  min?: string;
  max?: string;
  /** Accessible name of the calendar button inside the field (default "Open calendar"). */
  calendarLabel?: string;
}

/** The browser's own calendar icon is hidden: our 44 px calendar button replaces it (one icon, a big target). */
const HIDE_NATIVE_ICON = '[&::-webkit-calendar-picker-indicator]:hidden';

/**
 * Floor on the whole field (the Field wrapper, not an inner box, so a flex row cannot shrink it): 11 rem holds
 * "dd/mm/yyyy" at 16 px plus the 12 px start padding and the 44 px calendar button. Never shrinks below it.
 */
export const DATE_MIN_WIDTH = 'min-w-44 shrink-0';

/**
 * Opens the browser's calendar for a date input (D51). Where `showPicker` is missing (older browsers, jsdom) or not
 * allowed (no user gesture, cross-origin frame), it only focuses the field, so typing still works.
 */
export function openDatePicker(input: HTMLInputElement | null): void {
  if (!input || input.disabled || input.readOnly) return;
  if (document.activeElement !== input) input.focus();
  if (typeof input.showPicker !== 'function') return;
  try {
    input.showPicker();
  } catch (error) {
    // The browser refused (NotAllowedError, SecurityError…): the field keeps focus and the user can type the date.
    // Anything that is not a browser refusal is a bug and is not hidden.
    if (!(error instanceof DOMException)) throw error;
  }
}

/** Keys that open the calendar from the keyboard; digits and arrows still edit the dd/mm/yyyy segments. */
const OPEN_KEYS = new Set(['Enter', ' ']);

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

interface CalendarButtonProps {
  label: string;
  disabled?: boolean;
  onOpen: () => void;
}

/**
 * The 44 x 44 calendar button at the end of the field. Out of the tab order (Enter or Space on the field opens the
 * same calendar), and a mouse press keeps the focus in the field.
 */
function CalendarButton({ label, disabled, onOpen }: CalendarButtonProps) {
  // The wrapper does the positioning: the shared press/pop motion classes set `position: relative` on the button itself,
  // which overrode `absolute` and dropped a 19 px button under the field (D51).
  return (
    <span className="absolute inset-y-0 end-0 flex w-11">
      <button
        type="button"
        tabIndex={-1}
        aria-label={label}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onOpen}
        className="ui-press ui-pop grid size-full min-h-11 cursor-pointer place-items-center rounded-e-control text-fg-muted hover:text-fg disabled:cursor-not-allowed disabled:text-fg-disabled"
      >
        <Icon name="calendar" size={20} />
      </button>
    </span>
  );
}

/** Click, Enter and Space open the calendar after the caller's own handlers (which may cancel with preventDefault). */
function openHandlers(
  onClick: ((e: MouseEvent<HTMLInputElement>) => void) | undefined,
  onKeyDown: ((e: KeyboardEvent<HTMLInputElement>) => void) | undefined,
) {
  return {
    click(e: MouseEvent<HTMLInputElement>) {
      onClick?.(e);
      if (!e.defaultPrevented) openDatePicker(e.currentTarget);
    },
    keyDown(e: KeyboardEvent<HTMLInputElement>) {
      onKeyDown?.(e);
      if (e.defaultPrevented || !OPEN_KEYS.has(e.key)) return;
      e.preventDefault();
      openDatePicker(e.currentTarget);
    },
  };
}

/**
 * Date field built on the native date input: keyboard segments, the browser's own calendar popup and screen reader
 * support come for free, and nothing is loaded from a CDN. D51: a click anywhere in the field (or Enter / Space)
 * opens the calendar, not just the dd/mm/yyyy segment; a visible 44 px calendar button sits at its end.
 */
export const DatePicker = forwardRef<HTMLInputElement, DatePickerProps>(
  function DatePicker(props, ref) {
    const { field, rest } = splitFieldProps(props);
    const { onChange, onClick, onKeyDown, className, calendarLabel = 'Open calendar', ...inputProps } = rest;
    const input = useRef<HTMLInputElement | null>(null);
    const { click, keyDown } = openHandlers(onClick, onKeyDown);
    return (
      <Field {...field} className={cx(DATE_MIN_WIDTH, field.className)}>
        {(control) => (
          <div className="relative">
            <input
              ref={(el) => {
                input.current = el;
                assignRef(ref, el);
              }}
              {...control}
              {...inputProps}
              type="date"
              onChange={(e) => onChange?.(e.currentTarget.value)}
              onClick={click}
              onKeyDown={keyDown}
              className={cx(controlClass, 'cursor-pointer pe-11', HIDE_NATIVE_ICON, className)}
            />
            <CalendarButton
              label={calendarLabel}
              disabled={inputProps.disabled || inputProps.readOnly}
              onOpen={() => openDatePicker(input.current)}
            />
          </div>
        )}
      </Field>
    );
  },
);
