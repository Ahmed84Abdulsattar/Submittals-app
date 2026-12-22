import type { FieldOwnProps } from '../field/field';
import { Combobox } from '../combobox/combobox';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends FieldOwnProps {
  options: readonly SelectOption[];
  /** The chosen option's value; '' = the empty choice. */
  value?: string;
  onValueChange?: (value: string) => void;
  /** Label of the empty choice (value ""), e.g. "All statuses". Omit to have no empty choice. */
  placeholder?: string;
  /** Said in the field, which is then off, when there is nothing to choose from. */
  emptyText?: string;
  disabled?: boolean;
  /** The options are still being fetched: the field is off, says "Loading" (not `emptyText`) and shows a spinner. */
  loading?: boolean;
  title?: string;
  className?: string;
}

/** From this many options on, typing filters the list. */
const SEARCH_FROM = 9;
const none = () => undefined;

/**
 * A field with a list to choose from. The list always has the same look: it opens under the field, shows about six rows
 * and scrolls; a long one is searched by typing (product owner, 16 Dec 2026: the browser's own list opened over the
 * field and filled the window). Without any option the field is off and says why.
 */
export function Select({ options, value = '', onValueChange = none, placeholder, emptyText = 'Nothing to choose', disabled, loading, className, ...rest }: SelectProps) {
  const empty = options.length === 0 && loading !== true;
  const choices = placeholder === undefined ? options : [{ value: '', label: placeholder }, ...options];
  return (
    <Combobox
      {...rest}
      options={empty ? [] : choices}
      value={value}
      onChange={onValueChange}
      placeholder={empty ? emptyText : placeholder}
      searchable={options.length >= SEARCH_FROM}
      icon="chevron-down"
      disabled={disabled === true || empty}
      loading={loading}
      inputClassName={className}
    />
  );
}
