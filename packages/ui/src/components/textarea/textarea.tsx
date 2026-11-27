import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cx } from '../../lib/cx';
import { Field, controlClass, splitFieldProps, type FieldOwnProps } from '../field/field';

export interface TextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'>, FieldOwnProps {
  /** Controlled value; required so the character counter is always accurate. */
  value: string;
}

/** Multi-line text input with label, hint and error wiring and a counter when maxLength is set. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea(props, ref) {
    const { field, rest } = splitFieldProps(props);
    const { className, rows = 4, value, maxLength, ...textareaProps } = rest;
    return (
      <Field {...field}>
        {(control) => (
          <div className="flex flex-col gap-1">
            <textarea
              ref={ref}
              {...control}
              {...textareaProps}
              value={value}
              rows={rows}
              maxLength={maxLength}
              className={cx(controlClass, 'min-h-24 resize-y py-2', className)}
            />
            {maxLength !== undefined && (
              <p className="text-end text-xs text-fg-muted" data-testid="textarea-counter">
                {value.length} / {maxLength}
              </p>
            )}
          </div>
        )}
      </Field>
    );
  },
);
