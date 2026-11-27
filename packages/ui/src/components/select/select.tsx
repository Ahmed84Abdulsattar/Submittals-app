import { forwardRef, type SelectHTMLAttributes } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Field, controlClass, splitFieldProps, type FieldOwnProps } from '../field/field';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'>, FieldOwnProps {
  options: readonly SelectOption[];
  /** Label of the empty option (value ""). Omit to have no empty option. */
  placeholder?: string;
}

/** Native select (best on mobile, fully keyboard operable) with the shared control look. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(props, ref) {
  const { field, rest } = splitFieldProps(props);
  const { options, placeholder, className, ...selectProps } = rest;
  return (
    <Field {...field}>
      {(control) => (
        <div className="ui-nudge-host relative">
          <select
            ref={ref}
            {...control}
            {...selectProps}
            className={cx(controlClass, 'appearance-none pe-10', className)}
          >
            {placeholder !== undefined && <option value="">{placeholder}</option>}
            {options.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
          </select>
          <Icon
            name="chevron-down"
            size={20}
            className="ui-nudge-down pointer-events-none absolute inset-e-3 inset-y-0 my-auto text-fg-muted"
          />
        </div>
      )}
    </Field>
  );
});
