import { useCallback, useMemo, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { layerStyle, useAnchoredLayer, type LayerPlace, type LayerRules } from '../../lib/use-anchored-layer';
import { firstOptions, rankOptions, type ComboboxOption } from './rank-options';

/** Rows drawn of a long list, best match first: thousands of rows make every key press slow, and nobody reads that far. */
export const MAX_SHOWN = 100;
/** Six rows and the half of the next one, so a longer list shows that it scrolls. */
const MAX_LIST = 294;
/** Three rows. With less room than this under the field the list opens above it. */
const MIN_BELOW = 140;
const MIN_WIDTH = 240;

/** Under the field, at least as wide as it. */
const LIST: LayerRules = { width: (field) => Math.max(field, MIN_WIDTH), need: MIN_BELOW };

export const listStyle = (place: LayerPlace): CSSProperties => ({ ...layerStyle(place), maxHeight: Math.min(MAX_LIST, place.room) });

interface Args {
  options: readonly ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  input: RefObject<HTMLInputElement | null>;
  /** False for short lists: the field cannot be typed in; a letter jumps to the next option that starts with it. */
  searchable: boolean;
  /** Choosing leaves the list open for the next choice; the caller takes the chosen option out of `options`. */
  keepOpen?: boolean;
}

/**
 * State of a select-only combobox with a filter: `query` is null until the user types (the input then shows the chosen
 * option); typing filters the list; Enter or a click chooses; Escape, Tab or leaving the field closes without a change.
 */
export function useCombobox({ options, value, onChange, input, searchable, keepOpen = false }: Args) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const ranked = useMemo(() => rankOptions(options, query ?? ''), [options, query]);
  // A list that cannot be searched is short, and its letters must reach every option.
  const { shown, positions } = useMemo(() => firstOptions(ranked, value, searchable ? MAX_SHOWN : Infinity), [ranked, value, searchable]);
  const close = useCallback(() => {
    setOpen(false);
    setQuery(null);
  }, []);
  const { place, measure } = useAnchoredLayer(open, input, LIST, close);
  const openAt = (index: number) => {
    if (!open) measure();
    setOpen(true);
    setActive(Math.max(0, index));
  };
  const choose = (option: ComboboxOption | undefined) => {
    if (!option || option.disabled) return;
    if (keepOpen) {
      setQuery(null);
      // The option after the chosen one takes its place in the list.
      setActive(query === null ? Math.max(0, Math.min(active, shown.length - 2)) : 0);
    } else close();
    if (option.value !== value) onChange(option.value);
  };
  const type = (text: string) => {
    setQuery(text);
    openAt(0);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => keyAction(e, { open, active, shown, value, searchable, openAt, setActive, choose, close });
  return { open, query, active, shown, positions, found: ranked.length, place, setActive, openAt, close, choose, type, onKeyDown };
}

interface KeyState {
  open: boolean;
  active: number;
  shown: readonly ComboboxOption[];
  value: string;
  searchable: boolean;
  openAt: (index: number) => void;
  setActive: (index: number) => void;
  choose: (option: ComboboxOption | undefined) => void;
  close: () => void;
}

/** A field that cannot be typed in: Space opens or chooses, a letter goes to the next option starting with it. */
function typeAhead(key: string, s: KeyState): (() => void) | undefined {
  if (s.searchable || key.length !== 1) return undefined;
  if (key === ' ') return () => (s.open ? s.choose(s.shown[s.active]) : s.openAt(Math.max(0, s.shown.findIndex((o) => o.value === s.value))));
  const starts = (i: number) => s.shown[i]?.label.toLowerCase().startsWith(key.toLowerCase()) === true;
  const from = s.open ? s.active + 1 : 0;
  const next = s.shown.map((_, i) => (from + i) % s.shown.length).find(starts);
  return next === undefined ? undefined : () => (s.open ? s.setActive(next) : s.openAt(next));
}

function keyAction(e: KeyboardEvent<HTMLInputElement>, s: KeyState) {
  const last = s.shown.length - 1;
  const current = Math.max(0, s.shown.findIndex((o) => o.value === s.value));
  const moves: Record<string, () => void> = {
    ArrowDown: () => (s.open ? s.setActive(Math.min(last, s.active + 1)) : s.openAt(current)),
    ArrowUp: () => (s.open ? s.setActive(Math.max(0, s.active - 1)) : s.openAt(current)),
    PageDown: () => s.open && s.setActive(Math.min(last, s.active + 10)),
    PageUp: () => s.open && s.setActive(Math.max(0, s.active - 10)),
    Enter: () => (s.open ? s.choose(s.shown[s.active]) : s.openAt(current)),
    Escape: () => s.close(),
  };
  if (e.key === 'Tab') {
    s.close();
    return;
  }
  const move = moves[e.key] ?? (e.ctrlKey || e.metaKey || e.altKey ? undefined : typeAhead(e.key, s));
  if (!move || (e.key === 'Escape' && !s.open)) return;
  e.preventDefault();
  // Escape closes the list only, not the dialog around it.
  if (e.key === 'Escape') e.stopPropagation();
  move();
}
