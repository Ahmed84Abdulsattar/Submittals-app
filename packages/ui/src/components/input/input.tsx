import { forwardRef, type InputHTMLAttributes } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Field, controlClass, splitFieldProps, type FieldOwnProps } from '../field/field';

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'>, FieldOwnProps {
  /** Decorative icon shown at the inline start (e.g. "search"). */
  icon?: IconName;
}

/** Text input with label, hint and error wiring. Use type="search" for filters. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(props, ref) {
  const { field, rest } = splitFieldProps(props);
  const { icon, className, ...inputProps } = rest;
  return (
    <Field {...field}>
      {(control) => (
        <div className="relative">
          {icon && (
            <Icon
              name={icon}
              size={20}
              className="pointer-events-none absolute inset-s-3 top-1/2 -translate-y-1/2 text-fg-muted"
            />
          )}
          <input
            ref={ref}
            {...control}
            {...inputProps}
            className={cx(controlClass, icon && 'ps-10', className)}
          />
        </div>
      )}
    </Field>
  );
});
