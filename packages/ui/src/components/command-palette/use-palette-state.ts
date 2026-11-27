import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { actionSection } from './palette-list';
import {
  buildSections,
  extractTokens,
  flatten,
  type CommandGroup,
  type CommandItem,
  type CommandSelection,
  type CommandToken,
  type TokenVocabulary,
} from './palette-model';

export interface PaletteStateInput {
  groups: readonly CommandGroup[];
  items: readonly CommandItem[];
  recent?: readonly CommandItem[];
  recentLabel?: string;
  vocabulary?: readonly TokenVocabulary[];
  onSelect: (selection: CommandSelection) => void;
  onSearch?: (query: string, tokens: readonly CommandToken[]) => void;
  searchDelayMs?: number;
  close: () => void;
}

/** Debounced server search (section 14.5: 120 ms). The latest callback is always used. */
function useDebouncedSearch(query: string, tokens: readonly CommandToken[], delay: number, onSearch?: PaletteStateInput['onSearch']) {
  const latest = useRef(onSearch);
  useEffect(() => {
    latest.current = onSearch;
  });
  useEffect(() => {
    const timer = window.setTimeout(() => latest.current?.(query, tokens), delay);
    return () => window.clearTimeout(timer);
  }, [query, tokens, delay]);
}

const MOVES: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

interface KeyContext {
  query: string;
  tokens: readonly CommandToken[];
  drill: CommandItem | null;
  active: CommandItem | null;
  move: (step: number) => void;
  choose: (row: CommandItem) => void;
  enterDrill: (item: CommandItem) => void;
  back: () => void;
  setTokens: (tokens: readonly CommandToken[]) => void;
}

/** Arrows move, Enter opens, Tab lists the item's actions, Esc / Backspace leave them, Backspace removes the last chip. */
function handleKey(e: KeyboardEvent<HTMLInputElement>, c: KeyContext): void {
  const step = MOVES[e.key];
  const stop = () => {
    e.preventDefault();
    e.stopPropagation();
  };
  if (step !== undefined) {
    e.preventDefault();
    c.move(step);
  } else if (e.key === 'Enter' && c.active && !e.nativeEvent.isComposing) {
    e.preventDefault();
    c.choose(c.active);
  } else if (e.key === 'Tab') {
    // The focus stays in the input; Tab only lists the highlighted item's actions.
    stop();
    if (!e.shiftKey && !c.drill && c.active?.actions?.length) c.enterDrill(c.active);
  } else if ((e.key === 'Escape' || (e.key === 'Backspace' && !c.query)) && c.drill) {
    stop();
    c.back();
  } else if (e.key === 'Backspace' && !c.query && e.currentTarget.selectionStart === 0 && c.tokens.length > 0) {
    e.preventDefault();
    c.setTokens(c.tokens.slice(0, -1));
  }
}

/** Free text and chips: complete words that are known tokens become chips as they are typed. */
function useQuery(vocabulary: readonly TokenVocabulary[], onChange: () => void) {
  const [query, setQuery] = useState('');
  const [tokens, setTokens] = useState<readonly CommandToken[]>([]);
  const changeQuery = (text: string) => {
    const next = extractTokens(text, tokens, vocabulary);
    setQuery(next.text);
    if (next.tokens.length !== tokens.length || next.tokens.some((t, i) => t !== tokens[i])) setTokens(next.tokens);
    onChange();
  };
  const removeToken = (token: CommandToken) => setTokens(tokens.filter((t) => t !== token));
  return { query, tokens, setTokens, changeQuery, removeToken };
}

/** Query, chips, drill-in (Tab), active row and the keyboard of the palette input. */
export function usePaletteState(input: PaletteStateInput) {
  const { groups, items, recent, recentLabel, onSelect, close } = input;
  const [drill, setDrill] = useState<CommandItem | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const q = useQuery(input.vocabulary ?? [], () => setActiveId(null));
  const { query, tokens } = q;
  useDebouncedSearch(query, tokens, input.searchDelayMs ?? 120, input.onSearch);
  const sections = useMemo(
    () => (drill ? [actionSection(drill)] : buildSections(groups, items, query, tokens, recent, recentLabel)),
    [drill, groups, items, query, tokens, recent, recentLabel],
  );
  const rows = useMemo(() => flatten(sections), [sections]);
  const active = rows.find((r) => r.id === activeId) ?? rows[0] ?? null;
  const choose = (row: CommandItem) => {
    const action = drill?.actions?.find((a) => `${drill.id}::${a.id}` === row.id);
    onSelect({ item: drill ?? row, action, query, tokens });
    close();
  };
  const move = (step: number) => {
    const at = active ? rows.indexOf(active) : -1;
    if (rows.length > 0) setActiveId(rows[(at + step + rows.length) % rows.length]?.id ?? null);
  };
  const back = () => {
    setActiveId(drill?.id ?? null);
    setDrill(null);
  };
  const enterDrill = (item: CommandItem) => {
    setDrill(item);
    setActiveId(null);
  };
  const ctx: KeyContext = { query, tokens, drill, active, move, choose, enterDrill, back, setTokens: q.setTokens };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => handleKey(e, ctx);
  return { ...q, drill, sections, active, choose, setActiveId, onKeyDown, back };
}
