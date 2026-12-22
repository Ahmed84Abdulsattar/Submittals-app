import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type Ref,
  type RefObject,
} from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Field, controlClass, splitFieldProps, type FieldOwnProps } from '../field/field';

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'type'>, FieldOwnProps {
  /** Accessible names of the eye button (English defaults, ADR-0004). */
  showLabel?: string;
  hidePasswordLabel?: string;
}

function setRefs<T>(value: T, ...refs: (Ref<T> | undefined)[]): void {
  for (const ref of refs) {
    if (typeof ref === 'function') ref(value);
    else if (ref) ref.current = value;
  }
}

/** Hidden again whenever the field's form is submitted (the password is never left on screen after Save / Sign in). */
function useHideOnSubmit(input: RefObject<HTMLInputElement | null>, setVisible: (visible: boolean) => void): void {
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const hide = () => setVisible(false);
    form.addEventListener('submit', hide);
    return () => form.removeEventListener('submit', hide);
  }, [input, setVisible]);
}

/** The caret and selection survive the type switch (some browsers reset them when `type` changes). */
function useKeepSelection(input: RefObject<HTMLInputElement | null>, visible: boolean) {
  const selection = useRef<[number | null, number | null] | null>(null);
  useLayoutEffect(() => {
    const el = input.current;
    const saved = selection.current;
    if (!el || !saved || document.activeElement !== el) return;
    el.setSelectionRange(saved[0], saved[1]);
    selection.current = null;
  }, [input, visible]);
  return () => {
    const el = input.current;
    if (el) selection.current = [el.selectionStart, el.selectionEnd];
  };
}

/** Shown or hidden: toggled by the eye, hidden again on submit, the caret kept across the switch. */
function useReveal(input: RefObject<HTMLInputElement | null>) {
  const [visible, setVisible] = useState(false);
  useHideOnSubmit(input, setVisible);
  const saveSelection = useKeepSelection(input, visible);
  const toggle = () => {
    saveSelection();
    setVisible((v) => !v);
  };
  return { visible, toggle };
}

/**
 * Password field with a show / hide "eye" button at the end (D61b). The button is a real `type="button"` (never
 * submits), 44 px, outside the label (the field's name stays its label), with aria-pressed and "Show password" /
 * "Hide password". A pointer press keeps focus and the caret in the field; with the keyboard it is a normal button
 * (Tab, Space / Enter). Hidden again after the form is submitted and whenever the field mounts (navigation).
 * `autoComplete` is the caller's: current-password or new-password.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(props, ref) {
  const { showLabel = 'Show password', hidePasswordLabel = 'Hide password', ...fieldProps } = props;
  const { field, rest } = splitFieldProps(fieldProps);
  const { className, ...inputProps } = rest;
  const input = useRef<HTMLInputElement | null>(null);
  const { visible, toggle } = useReveal(input);
  return (
    <Field {...field}>
      {(control) => (
        <div className="relative">
          <input
            ref={(el) => setRefs(el, input, ref)}
            {...control}
            {...inputProps}
            type={visible ? 'text' : 'password'}
            className={cx(controlClass, 'pe-12', className)}
          />
          <button
            type="button"
            aria-label={visible ? hidePasswordLabel : showLabel}
            aria-pressed={visible}
            aria-controls={control.id}
            disabled={inputProps.disabled}
            // A pointer press must not take focus from the field (the caret stays where it was).
            onMouseDown={(event) => event.preventDefault()}
            onClick={toggle}
            // Centred with auto margins, not a translate: ui-press clears `translate` under reduced motion.
            className="ui-focus ui-press absolute inset-y-0 inset-e-0 my-auto inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-fg-muted hover:text-fg disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled)"
          >
            <Icon name={visible ? 'eye-off' : 'eye'} size={20} />
          </button>
        </div>
      )}
    </Field>
  );
});
