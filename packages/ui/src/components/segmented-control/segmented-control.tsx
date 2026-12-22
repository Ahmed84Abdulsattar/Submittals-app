import { useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { cx } from '../../lib/cx';
import { InfoButton } from '../field/field';
import { useContentThumb, useTightFit } from './use-segment-fit';

export interface SegmentedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  options: readonly SegmentedOption[];
  /** Accessible name of the group, e.g. "Log". */
  label: string;
  /** Controlled selected value. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  /**
   * `equal` (default): every segment as wide as the widest. `content`: each segment as wide as its label (12 px
   * padding) and the thumb measures the selected one, for tight toolbars (Register at 1440 with the side panel open).
   */
  fit?: 'equal' | 'content';
  /**
   * `compact`: 12 px labels and 8 px side padding, for three long labels at 360 px (the phone filter panel). With
   * `fullWidth` and `fit="content"` the segments then share the width without cutting "As Built" off (D45).
   */
  density?: 'default' | 'compact';
  /** Show `label` as a visible 20 px label line above the control, like the fields around it ( "Log" in a filter row). */
  showLabel?: boolean;
  /** Help text as an info icon on the label line (needs showLabel). */
  info?: string;
  className?: string;
}

/**
 * Segment heights. The md TRACK is 44 px like Select / Input / SearchField (36 px segment + 2 x 4 px padding, no
 * edge), so its label line and bottom line up with them in a filter row.
 */
const sizes = { sm: 'min-h-9', md: 'min-h-9' } as const;

/** Index of the option a navigation key moves to (skipping disabled ones), or -1 for other keys. */
export function nextIndex(options: readonly SegmentedOption[], from: number, key: string): number {
  const n = options.length;
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[key];
  if (key === 'Home') return options.findIndex((o) => !o.disabled);
  if (key === 'End') return options.findLastIndex((o) => !o.disabled);
  if (step === undefined) return -1;
  for (let i = 1; i <= n; i += 1) {
    const at = (from + step * i + n * i) % n;
    if (!options[at]?.disabled) return at;
  }
  return -1;
}

/** Selection state, roving focus and keyboard handling. A value prop makes it controlled. */
function useSegmented(props: SegmentedControlProps) {
  const { options, value, defaultValue, onValueChange } = props;
  const [inner, setInner] = useState(defaultValue ?? options.find((o) => !o.disabled)?.value ?? '');
  const selected = value ?? inner;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const at = Math.max(
    0,
    options.findIndex((o) => o.value === selected),
  );
  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    if (value === undefined) setInner(option.value);
    onValueChange?.(option.value);
    refs.current[index]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const next = nextIndex(options, at, e.key);
    if (next < 0) return;
    e.preventDefault();
    choose(next);
  };
  return { selected, at, refs, choose, onKeyDown };
}

interface SegmentProps {
  option: SegmentedOption;
  on: boolean;
  size: 'sm' | 'md';
  content: boolean;
  /** Content fit across the full width (segments grow), compact padding and type (`density="compact"`). */
  fill: boolean;
  compact: boolean;
  register: (el: HTMLButtonElement | null) => void;
  onChoose: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}

function segmentBox(content: boolean, fill: boolean, compact: boolean): string {
  if (compact) return cx('px-2 text-xs', (fill || !content) && 'flex-1');
  if (content) return cx('px-3 text-sm', fill && 'flex-1');
  return 'flex-1 px-4 text-sm';
}

function Segment({ option, on, size, content, fill, compact, register, onChoose, onKeyDown }: SegmentProps) {
  return (
    <button
      ref={register}
      type="button"
      role="radio"
      aria-checked={on}
      tabIndex={on ? 0 : -1}
      disabled={option.disabled}
      onClick={onChoose}
      onKeyDown={onKeyDown}
      className={cx(
        'ui-focus ui-press relative z-10 cursor-pointer whitespace-nowrap rounded-sm font-medium disabled:cursor-not-allowed disabled:text-fg-disabled',
        sizes[size],
        segmentBox(content, fill, compact),
        on ? 'text-fg' : 'text-fg-muted hover:bg-hover hover:text-fg active:bg-selected',
      )}
    >
      {option.label}
    </button>
  );
}

function trackLayout(content: boolean, fullWidth?: boolean): string {
  if (fullWidth) return content ? 'flex w-full' : 'grid w-full grid-flow-col auto-cols-fr';
  return content ? 'inline-flex' : 'inline-grid grid-flow-col auto-cols-fr';
}

const trackClass = (content: boolean, fullWidth?: boolean, className?: string) =>
  cx('relative rounded-md bg-tint p-1', trackLayout(content, fullWidth), className);

/** Equal fit: the thumb is one n-th of the track, moved by whole segments. */
const equalThumb = (at: number, count: number) => ({
  inlineSize: `calc((100% - 0.5rem) / ${count})`,
  transform: `translateX(${at * 100}%)`,
});

/** D45: labels that do not fit (three logs at 360 px) switch to the compact content fit across the whole width. */
function useTrackFit(track: RefObject<HTMLDivElement | null>, refs: RefObject<(HTMLButtonElement | null)[]>, props: SegmentedControlProps) {
  const tight = useTightFit(track, refs, props.fit === 'content');
  return {
    tight,
    content: props.fit === 'content' || tight,
    fullWidth: Boolean(props.fullWidth) || tight,
    compact: props.density === 'compact' || tight,
  };
}

/**
 * Segmented control for a single choice among a few filter values (Log: SD / MS / Both): a tinted 8 px track and a
 * white 4 px thumb that slides to the selected segment (160 ms, transform only). Views switch with Tabs instead. Radio-group semantics: arrows, Home and End move and
 * select, Tab enters and leaves the group. 44 px tall by default.
 */
function SegmentedTrack(props: SegmentedControlProps) {
  const { options, label, size = 'md' } = props;
  const { selected, at, refs, choose, onKeyDown } = useSegmented(props);
  const track = useRef<HTMLDivElement>(null);
  const { tight, content, fullWidth, compact } = useTrackFit(track, refs, props);
  const thumb = useContentThumb(track, refs, at, content) ?? equalThumb(at, options.length);
  return (
    <div
      ref={track}
      role="radiogroup"
      aria-label={label}
      data-fit={content ? 'content' : undefined}
      data-tight={tight ? '' : undefined}
      className={trackClass(content, fullWidth, props.className)}
    >
      <span
        aria-hidden="true"
        style={thumb}
        className="ui-motion absolute inset-y-1 start-1 rounded-sm ui-segment-thumb transition-transform duration-(--motion-thumb) ease-spring"
      />
      {options.map((o, i) => (
        <Segment
          key={o.value}
          option={o}
          on={o.value === selected}
          size={size}
          content={content}
          fill={fullWidth}
          compact={compact}
          register={(el) => {
            refs.current[i] = el;
          }}
          onChoose={() => choose(i)}
          onKeyDown={onKeyDown}
        />
      ))}
    </div>
  );
}

/**
 * Segmented control with an optional visible label line (20 px, 13 px / 500, optional info icon) so it sits on the same
 * label line and control line (44 px) as the selects and inputs next to it in a filter row.
 */
export function SegmentedControl(props: SegmentedControlProps) {
  const id = useId();
  // Other options (a project with fewer logs) start a new track: the fit and the thumb are measured for them.
  const options = props.options.map((o) => o.value).join('|');
  if (!props.showLabel) return <SegmentedTrack key={options} {...props} />;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex h-5 items-center gap-1.5">
        <span className="text-sm font-medium leading-5 text-fg">{props.label}</span>
        {props.info && <InfoButton text={props.info} id={id} />}
      </div>
      <SegmentedTrack key={options} {...props} />
    </div>
  );
}
