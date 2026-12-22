import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import type { LayerPlace } from '../../lib/use-anchored-layer';
import { Spinner } from '../feedback/spinner';
import { Field, controlClass, splitFieldProps, type FieldControlProps, type FieldOwnProps } from '../field/field';
import type { ComboboxOption } from './rank-options';
import { listStyle, useCombobox } from './use-combobox';

export interface ComboboxProps extends FieldOwnProps {
  options: readonly ComboboxOption[];
  /** The chosen option's value; '' = none (the input then shows `placeholder`). */
  value: string;
  onChange: (value: string) => void;
  /** Shown in the empty input, e.g. "All projects" or "Type a code or name". */
  placeholder?: string;
  /** Shown in the list when nothing matches. */
  noMatch?: string;
  /** "3 projects match" for screen readers; default "n results". */
  countLabel?: (count: number) => string;
  /** Decorative content inside the start of the input (e.g. the chosen project's photo); the input gets the padding. */
  leading?: ReactNode;
  disabled?: boolean;
  /** The options are still being fetched: the field is off, says `loadingText` and shows a spinner at its end. */
  loading?: boolean;
  /** Said in the empty field while loading. Default "Loading". */
  loadingText?: string;
  /** Typing filters the list (default). False for short lists: the field only opens it. */
  searchable?: boolean;
  /** Shown in the open field of a searchable list until something is typed. */
  searchHint?: string;
  /** For picking several (MultiPick): the list stays open after a choice. `options` must then leave out what is chosen. */
  keepOpen?: boolean;
  /** The marker at the end of the field (default the magnifier). */
  icon?: IconName;
  inputClassName?: string;
  title?: string;
}

type ControlProps = Omit<ComboboxProps, keyof FieldOwnProps> & { label: string; control: FieldControlProps };

/**
 * A select you can type into (ARIA 1.2 combobox with a list box): typing a code or a name filters the options, best match
 * first; arrows move, Enter chooses, Escape closes. For long lists (projects) where a native select means scrolling.
 */
export function Combobox(props: ComboboxProps) {
  const { field, rest } = splitFieldProps(props);
  return <Field {...field}>{(control) => <ComboControl {...rest} label={field.label} control={control} />}</Field>;
}

const defaultCount = (n: number) => `${n} ${n === 1 ? 'result' : 'results'}`;
const withHint = (o: ComboboxOption) => (o.hint ? `${o.hint} · ${o.label}` : o.label);

const NARROW = 'Type to narrow the list';

/** How many options match what was typed, and, opened or typed, that a long list is not shown whole. */
function saidOf({ query, found, shown }: ReturnType<typeof useCombobox>, countLabel: (count: number) => string): string {
  const cut = found > shown.length;
  if (query === null && !cut) return '';
  return cut ? `${countLabel(found)}. ${NARROW}` : countLabel(found);
}

/** An open list with a search says so in the empty field (the chosen option keeps its tick); a short one is not typed in. */
const typedText = (searchable: boolean, open: boolean, searchHint: string, placeholder: string | undefined) => ({
  readOnly: !searchable,
  'aria-autocomplete': searchable ? ('list' as const) : ('none' as const),
  placeholder: open && searchable ? searchHint : placeholder,
});

/** While the options load the field is off and says so. */
function stateOf(p: Pick<ComboboxProps, 'loading' | 'loadingText' | 'disabled' | 'placeholder'>) {
  const loading = p.loading === true;
  return { loading, disabled: p.disabled === true || loading, placeholder: loading ? (p.loadingText ?? 'Loading') : p.placeholder };
}

/** The marker at the end of the field; a spinner while the options load. */
function EndMarker({ icon, loading }: { icon: IconName; loading: boolean }) {
  const place = 'pointer-events-none absolute inset-e-3 inset-y-0 my-auto text-fg-muted';
  return loading ? <Spinner size={16} label="" className={place} /> : <Icon name={icon} size={18} className={place} />;
}

function ComboControl(props: ControlProps) {
  const { options, value, onChange, noMatch = 'No match', countLabel = defaultCount, leading, searchable = true, searchHint = 'Type to search', icon = 'search', keepOpen, inputClassName, title, label, control } = props;
  const { loading, disabled, placeholder } = stateOf(props);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const box = useCombobox({ options, value, onChange, input, searchable, keepOpen });
  const chosen = options.find((o) => o.value === value);
  const current = () => Math.max(0, box.shown.findIndex((o) => o.value === value));
  return (
    <div className="ui-nudge-host relative">
      <input
        ref={input}
        {...control}
        type="text"
        role="combobox"
        aria-expanded={box.open}
        aria-controls={listId}
        aria-activedescendant={box.open && box.shown[box.active] ? `${listId}-${box.active}` : undefined}
        data-value={value}
        autoComplete="off"
        spellCheck={false}
        {...{ disabled, title, 'aria-busy': loading || undefined }}
        {...typedText(searchable, box.open, searchHint, placeholder)}
        value={box.query ?? (chosen && !(box.open && searchable) ? withHint(chosen) : '')}
        onChange={(e) => box.type(e.target.value)}
        onFocus={(e) => searchable && e.currentTarget.select()}
        onClick={() => (box.open ? !searchable && box.close() : box.openAt(current()))}
        onBlur={box.close}
        onKeyDown={box.onKeyDown}
        className={cx(controlClass, 'truncate pe-10', !searchable && !disabled && 'cursor-pointer', leading !== undefined && 'ps-11', inputClassName)}
      />
      {leading}
      <EndMarker icon={icon} loading={loading} />
      {box.open && box.place && (
        <OptionList id={listId} {...{ label, value, noMatch }} place={box.place} options={box.shown} positions={box.positions} found={box.found} active={box.active} onHover={box.setActive} onChoose={box.choose} />
      )}
      <span className="sr-only" aria-live="polite">{box.open ? saidOf(box, countLabel) : ''}</span>
    </div>
  );
}

interface OptionListProps {
  id: string;
  label: string;
  place: LayerPlace;
  options: readonly ComboboxOption[];
  /** Place of each option in the whole list, which holds `found` of them. */
  positions: readonly number[];
  found: number;
  active: number;
  value: string;
  noMatch: string;
  onHover: (index: number) => void;
  onChoose: (option: ComboboxOption) => void;
}

/** The list box, in a portal (never clipped by a scrolling parent), fixed under or over the input. */
function OptionList({ id, label, place, options, positions, found, active, value, noMatch, onHover, onChoose }: OptionListProps) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);
  const cut = found > options.length;
  return createPortal(
    <ul ref={list} id={id} role="listbox" aria-label={label} data-up={place.up || undefined} style={listStyle(place)} className="ui-menu glass-overlay fixed z-60 overflow-y-auto overscroll-contain rounded-xl p-1 text-fg shadow-overlay">
      {options.length === 0 && <li className="px-3 py-2.5 text-sm text-fg-muted">{noMatch}</li>}
      {options.map((o, i) => (
        <OptionRow key={o.value} id={`${id}-${i}`} index={i} option={o} place={cut ? { 'aria-posinset': positions[i], 'aria-setsize': found } : undefined} active={i === active} chosen={o.value === value} onHover={onHover} onChoose={onChoose} />
      ))}
      {/* Said by the live region; in the list box it would be neither an option nor a group. */}
      {cut && <li aria-hidden="true" className="px-3 py-2.5 text-sm text-fg-muted">{NARROW}</li>}
    </ul>,
    document.body,
  );
}

interface OptionRowProps {
  id: string;
  index: number;
  option: ComboboxOption;
  /** Place in the whole list, when not all of it is drawn. */
  place?: { 'aria-posinset': number | undefined; 'aria-setsize': number };
  active: boolean;
  chosen: boolean;
  onHover: (index: number) => void;
  onChoose: (option: ComboboxOption) => void;
}

function OptionRow({ id, index, option: o, place, active, chosen, onHover, onChoose }: OptionRowProps) {
  return (
    <li
      id={id}
      data-index={index}
      data-value={o.value}
      role="option"
      {...place}
      aria-selected={active}
      aria-disabled={o.disabled || undefined}
      // Focus stays in the input (aria-activedescendant); the row is reached by pointer and that input only.
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Enter' && onChoose(o)}
      onMouseMove={() => !active && onHover(index)}
      // A press must not blur (and close) the combobox before the click chooses.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onChoose(o)}
      className={cx('flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm', active && 'bg-selected', o.disabled && 'cursor-not-allowed text-fg-disabled')}
    >
      {o.hint && <span className="shrink-0 font-semibold tabular-nums">{o.hint}</span>}
      {o.hint && ' '}
      <span className="line-clamp-2 min-w-0 flex-1 py-1.5 wrap-anywhere" title={o.label}>
        {o.label}
      </span>
      {chosen && <Icon name="check" size={16} className="shrink-0" />}
    </li>
  );
}
