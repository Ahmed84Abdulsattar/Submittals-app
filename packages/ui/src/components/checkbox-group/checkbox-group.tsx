import { useId } from 'react';
import { cx } from '../../lib/cx';
import { FieldMessages } from '../field/field';

export interface CheckboxOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface CheckboxGroupProps {
  /** Visible group name (rendered as the fieldset legend). */
  legend: string;
  options: readonly CheckboxOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  /** Max columns on wide screens (fewer on narrow ones). Default 3. */
  columns?: 1 | 2 | 3 | 4;
  /**
   * `boxed` (default): the options sit in a bordered field box, like an input. `flat`: no inner border or fill, for a
   * group that already lives on a surface section (e.g. Members on Project settings). An error still draws a 2 px
   * start rule so the invalid state is not colour-only.
   */
  variant?: 'boxed' | 'flat';
  id?: string;
  className?: string;
}

const columnClass = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 min-[30rem]:grid-cols-2',
  3: 'grid-cols-1 min-[30rem]:grid-cols-2 min-[48rem]:grid-cols-3',
  4: 'grid-cols-2 min-[30rem]:grid-cols-3 min-[48rem]:grid-cols-4',
} as const;

/** Multi-select as native checkboxes in a fieldset. An empty selection is valid. Order of `value` follows `options`. */
export function CheckboxGroup(props: CheckboxGroupProps) {
  const { legend, hint, error, required, disabled, columns = 3, variant = 'boxed', id, className } = props;
  const auto = useId();
  const groupId = id ?? auto;
  const describedBy = [hint && `${groupId}-hint`, error && `${groupId}-error`]
    .filter(Boolean)
    .join(' ');

  return (
    <fieldset
      disabled={disabled}
      aria-describedby={describedBy || undefined}
      aria-invalid={error ? true : undefined}
      className={cx('flex min-w-0 flex-col gap-1 border-0 p-0', className)}
    >
      <legend className="mb-1 p-0 text-caption font-medium leading-5 text-fg">
        {legend}
        {required && <span aria-hidden="true"> *</span>}
      </legend>
      <div
        data-variant={variant}
        className={cx(
          'grid gap-x-4 gap-y-1',
          variant === 'boxed' && 'rounded-control border border-control bg-field p-2',
          variant === 'boxed' && error && 'border-2 border-fg',
          variant === 'flat' && '-mx-2',
          variant === 'flat' && error && 'border-s-2 border-fg ps-2',
          columnClass[columns],
        )}
      >
        <CheckboxItems {...props} />
      </div>
      <FieldMessages id={groupId} hint={hint} error={error} />
    </fieldset>
  );
}

function CheckboxItems({ options, value, onChange, disabled }: CheckboxGroupProps) {
  const toggle = (optionValue: string, checked: boolean) => {
    const selected = new Set(value);
    if (checked) selected.add(optionValue);
    else selected.delete(optionValue);
    onChange(options.map((o) => o.value).filter((v) => selected.has(v)));
  };
  return options.map((o) => (
    <CheckboxItem
      key={o.value}
      option={o}
      checked={value.includes(o.value)}
      groupDisabled={disabled}
      onToggle={toggle}
    />
  ));
}

interface CheckboxItemProps {
  option: CheckboxOption;
  checked: boolean;
  groupDisabled?: boolean;
  onToggle: (value: string, checked: boolean) => void;
}

function CheckboxItem({ option, checked, groupDisabled, onToggle }: CheckboxItemProps) {
  return (
    <label
      className={cx(
        'ui-tint flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-fg hover:bg-hover active:bg-selected',
        (groupDisabled || option.disabled) &&
          'cursor-not-allowed text-fg-disabled hover:bg-transparent',
      )}
    >
      <input
        type="checkbox"
        className="ui-focus size-5 shrink-0 accent-primary"
        checked={checked}
        disabled={option.disabled}
        onChange={(e) => onToggle(option.value, e.target.checked)}
      />
      <span className="min-w-0 break-words">{option.label}</span>
    </label>
  );
}
