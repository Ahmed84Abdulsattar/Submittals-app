import { useRef, useState, type RefObject } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Combobox } from '../combobox/combobox';
import type { ComboboxOption } from '../combobox/rank-options';
import type { FieldOwnProps } from '../field/field';

/** One choice of a MultiPick. */
export interface MultiPickOption extends ComboboxOption {
  /** Shorter text for the chip of a chosen option (a person's name without the e-mail). Default: hint and label. */
  chip?: string;
}

export interface MultiPickProps extends FieldOwnProps {
  options: readonly MultiPickOption[];
  /** The chosen values. One that is not in `options` (an archived project, a disabled user) has no chip and is kept. */
  value: readonly string[];
  /** The new choice, in the order of `options`. */
  onChange: (next: string[]) => void;
  /** Shown in the closed field, e.g. "Add a project: type a code or name". */
  placeholder?: string;
  /** Said under the field while nothing is chosen. */
  noneText?: string;
  noMatch?: string;
  /** Said in the list once nothing is left to add. */
  allChosenText?: string;
  disabled?: boolean;
  /** The options are still being fetched: the field is off with a spinner and the chosen chips cannot be removed. */
  loading?: boolean;
}

const fullText = (o: MultiPickOption) => (o.hint ? `${o.hint} · ${o.label}` : o.label);

/** The choice in the order of the options, then the values the options do not list. */
function inListOrder(options: readonly MultiPickOption[], ids: readonly string[]): string[] {
  const listed = options.map((o) => o.value).filter((v) => ids.includes(v));
  return [...listed, ...ids.filter((id) => !listed.includes(id))];
}

/**
 * Picks several from a long list: a field that finds one by typing (Combobox; its list stays open for the next choice)
 * and the chosen ones under it as chips, each with a remove button. The height does not grow with the list, and many
 * chips scroll in about four rows. For a short fixed list, CheckboxGroup shows every choice at once.
 */
export function MultiPick(props: MultiPickProps) {
  const { options, value, onChange, placeholder, noneText = 'None chosen', noMatch, allChosenText = 'Everything is chosen', wrapperClassName, loading, ...field } = props;
  /** Nothing to choose from: the field is off, as Select is. */
  const disabled = props.disabled === true || options.length === 0 || loading === true;
  const root = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState('');
  const chosen = options.filter((o) => value.includes(o.value));
  const left = options.filter((o) => !value.includes(o.value));
  const change = (id: string, next: readonly string[], verb: string) => {
    const option = options.find((o) => o.value === id);
    const count = chosen.length + (verb === 'added' ? 1 : -1);
    setSaid(option ? `${fullText(option)} ${verb}, ${count} chosen` : '');
    onChange(inListOrder(options, next));
  };
  return (
    <div ref={root} className={cx('flex min-w-0 flex-col gap-2', wrapperClassName)}>
      <Combobox
        {...field}
        options={left}
        value=""
        onChange={(id) => change(id, [...value, id], 'added')}
        placeholder={disabled ? undefined : placeholder}
        searchHint={chosen.length > 0 ? `${chosen.length} chosen, type to add more` : undefined}
        noMatch={left.length === 0 ? allChosenText : noMatch}
        disabled={disabled}
        loading={loading}
        keepOpen
      />
      {chosen.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{noneText}</p>
      ) : (
        <Chips label={field.label} chosen={chosen} root={root} onRemove={disabled ? null : (id) => change(id, value.filter((v) => v !== id), 'removed')} />
      )}
      <span className="sr-only" aria-live="polite">{said}</span>
    </div>
  );
}

interface ChipsProps {
  label: string;
  chosen: readonly MultiPickOption[];
  root: RefObject<HTMLDivElement | null>;
  onRemove: ((id: string) => void) | null;
}

function Chips({ label, chosen, root, onRemove }: ChipsProps) {
  const list = useRef<HTMLUListElement>(null);
  /** The button pressed goes away: the keyboard moves to the next chip, else the one before, else the field. */
  const remove = (id: string, index: number) => {
    const buttons = list.current?.querySelectorAll('button');
    (buttons?.[index + 1] ?? buttons?.[index - 1] ?? root.current?.querySelector('input'))?.focus();
    onRemove?.(id);
  };
  return (
    <ul
      ref={list}
      aria-label={`${label}: chosen`}
      // The padding keeps the focus ring of a chip inside the scroll box. Read only, nothing in it takes the focus: no box.
      className={cx('-m-1 flex list-none flex-wrap gap-2 p-1', onRemove && 'max-h-44 overflow-y-auto overscroll-contain')}
    >
      {chosen.map((option, i) => (
        <Chip key={option.value} option={option} onRemove={onRemove && (() => remove(option.value, i))} />
      ))}
    </ul>
  );
}

function Chip({ option, onRemove }: { option: MultiPickOption; onRemove: (() => void) | null }) {
  const full = fullText(option);
  return (
    <li title={full} className={cx('ui-chip-in inline-flex min-h-9 max-w-full items-center gap-1 rounded-sm bg-field-edge ps-3 text-sm', onRemove ? 'pe-1' : 'pe-3')}>
      <span className="truncate font-medium">{option.chip ?? full}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${full}`}
          className="ui-focus ui-press ui-pop inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm hover:bg-hover active:bg-selected"
        >
          <Icon name="x" size={16} />
        </button>
      )}
    </li>
  );
}
