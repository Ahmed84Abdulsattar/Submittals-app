import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type RefObject } from 'react';
import { rankOptions, type ComboboxOption } from './rank-options';

export interface ListPlace {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  /** Opens upwards when there is more room above. */
  up: boolean;
}

const GAP = 4;
const MAX_LIST = 360;

function placeOf(input: HTMLElement): ListPlace {
  const r = input.getBoundingClientRect();
  const below = window.innerHeight - r.bottom - GAP - 8;
  const above = r.top - GAP - 8;
  const up = below < 200 && above > below;
  return {
    top: up ? r.top - GAP : r.bottom + GAP,
    left: r.left,
    width: Math.max(r.width, 240),
    maxHeight: Math.min(MAX_LIST, up ? above : below),
    up,
  };
}

/** Keeps the list under (or over) the input while the page scrolls; a resize closes it, as the Menu does. */
function usePlace(open: boolean, input: RefObject<HTMLInputElement | null>, close: () => void) {
  const [place, setPlace] = useState<ListPlace | null>(null);
  /** Called when the list opens (an event, not an effect): measure the input there. */
  const measure = useCallback(() => input.current && setPlace(placeOf(input.current)), [input]);
  useEffect(() => {
    if (!open) return undefined;
    const follow = () => input.current && setPlace(placeOf(input.current));
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', close);
    };
  }, [open, input, close]);
  return { place, measure };
}

interface Args {
  options: readonly ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  input: RefObject<HTMLInputElement | null>;
}

/**
 * State of a select-only combobox with a filter: `query` is null until the user types (the input then shows the chosen
 * option); typing filters the list; Enter or a click chooses; Escape, Tab or leaving the field closes without a change.
 */
export function useCombobox({ options, value, onChange, input }: Args) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const shown = useMemo(() => rankOptions(options, query ?? ''), [options, query]);
  const close = useCallback(() => {
    setOpen(false);
    setQuery(null);
  }, []);
  const { place, measure } = usePlace(open, input, close);
  const openAt = (index: number) => {
    if (!open) measure();
    setOpen(true);
    setActive(Math.max(0, index));
  };
  const choose = (option: ComboboxOption | undefined) => {
    if (!option || option.disabled) return;
    close();
    if (option.value !== value) onChange(option.value);
  };
  const type = (text: string) => {
    setQuery(text);
    openAt(0);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => keyAction(e, { open, active, shown, value, openAt, setActive, choose, close });
  return { open, query, active, shown, place, setActive, openAt, close, choose, type, onKeyDown };
}

interface KeyState {
  open: boolean;
  active: number;
  shown: readonly ComboboxOption[];
  value: string;
  openAt: (index: number) => void;
  setActive: (index: number) => void;
  choose: (option: ComboboxOption | undefined) => void;
  close: () => void;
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
  const move = moves[e.key];
  if (!move || (e.key === 'Escape' && !s.open)) return;
  e.preventDefault();
  move();
}
