import { createContext, useContext, useId, type ReactNode } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Tooltip } from '../tooltip/tooltip';

/**
 * Class string shared by Input, Select and DatePicker so every control looks and focuses alike: white field, 8 px
 * radius, 1 px steel edge (slate on hover), a 1 px soft drop; focus is the 2 px slate ring only, no halo.
 */
export const controlClass = cx(
  'ui-focus ui-field block min-h-11 w-full min-w-0 text-ellipsis rounded-control border border-field-edge bg-field px-3 text-base text-fg shadow-[var(--field-inset)]',
  'ui-tint placeholder:text-fg-muted hover:border-field-edge-hover',
  'aria-[invalid=true]:border-2 aria-[invalid=true]:border-fg',
  'disabled:cursor-not-allowed disabled:border-line disabled:bg-subtle disabled:text-fg-disabled',
);

export interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  'aria-required'?: true;
}

/** Props every form control takes on top of the native element's own. */
export interface FieldOwnProps {
  /** Visible label. Always required: a placeholder is not a label. */
  label: string;
  /** Keep the label for screen readers but hide it visually (e.g. table filters). */
  hideLabel?: boolean;
  hint?: string;
  /** Error message. Shown with an icon and announced; never colour alone. */
  error?: string;
  required?: boolean;
  id?: string;
  /** Class for the wrapper (width, grid placement). */
  wrapperClassName?: string;
  /**
   * Help text as an info icon on the label line (16 px button, tooltip on hover and focus). Use it instead of a hint
   * under the control in filter rows and multi-column forms.
   */
  info?: string;
  /**
   * stacked (default): hint and error show under the control. inline: filter rows. There is never a hint (it becomes the
   * info icon) and never a message under the control. Inside a FilterBar this is the default.
   */
  layout?: 'stacked' | 'inline';
  /** Reserve a 20 px message slot under the control, so an error never shifts the neighbours of a multi-column row. */
  reserveMessage?: boolean;
}

/** FilterBar provides "inline" so every field inside it uses the filter-row geometry. */
export const FieldLayoutContext = createContext<'stacked' | 'inline'>('stacked');

export interface FieldProps extends Omit<FieldOwnProps, 'wrapperClassName'> {
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/** Separates the Field props from the native element props of a control. */
export function splitFieldProps<T extends FieldOwnProps>(props: T) {
  const {
    label,
    hideLabel,
    hint,
    error,
    required,
    id,
    wrapperClassName,
    info,
    layout,
    reserveMessage,
    ...rest
  } = props;
  return {
    field: {
      label,
      hideLabel,
      hint,
      error,
      required,
      id,
      info,
      layout,
      reserveMessage,
      className: wrapperClassName,
    },
    rest: { ...rest, required },
  };
}

export function FieldMessages({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  return (
    <>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-fg-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="flex items-start gap-1 text-sm font-medium text-fg">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </>
  );
}

/** The 16 px info button: a real button with a tooltip on hover and focus and a persistent description. */
export function InfoButton({ text, id }: { text: string; id: string }) {
  return (
    <Tooltip content={text} delay={100}>
      <button
        type="button"
        aria-label="More information"
        aria-describedby={id}
        className="ui-focus ui-press ui-pop inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:bg-hover hover:text-fg active:bg-selected"
      >
        <Icon name="info" size={16} />
        <span id={id} className="sr-only">
          {text}
        </span>
      </button>
    </Tooltip>
  );
}

/**
 * Label + control + messages wiring (ids, aria-describedby, aria-invalid). Geometry: a 20 px label line (14 px, 500)
 * with an optional info icon, a 6 px gap, then a 44 px control. In an items-end row control bottoms line up.
 */
export function Field(props: FieldProps) {
  const { label, hideLabel, hint, error, required, id, className, children } = props;
  const auto = useId();
  const controlId = id ?? auto;
  const inherited = useContext(FieldLayoutContext);
  const layout = props.layout ?? inherited;
  const inline = layout === 'inline';
  const info = props.info ?? (inline ? hint : undefined);
  const showHint = !inline && hint;
  const describedBy = [showHint && controlId + '-hint', !inline && error && controlId + '-error']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cx('relative flex min-w-0 flex-col gap-1.5', className)}>
      <div className={hideLabel ? 'sr-only' : 'flex h-5 items-center gap-1.5'}>
        <label htmlFor={controlId} className="text-sm font-medium leading-5 text-fg">
          {label}
          {required && <span aria-hidden="true"> *</span>}
        </label>
        {info && !hideLabel && <InfoButton text={info} id={controlId + '-info'} />}
      </div>
      {children({
        id: controlId,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : undefined,
        'aria-required': required ? true : undefined,
      })}
      {/* D51: no empty message box (the 6 px gap above it pushed the field's bottom below its neighbours). */}
      {!inline && (props.reserveMessage || showHint || error) && (
        <div className={props.reserveMessage ? 'min-h-5' : undefined}>
          <FieldMessages id={controlId} hint={showHint ? hint : undefined} error={error} />
        </div>
      )}
    </div>
  );
}
