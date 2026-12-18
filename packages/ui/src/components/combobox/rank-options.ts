/** One choice of a Combobox. `keywords` are extra texts a query may match (e.g. a project's code), never shown. */
export interface ComboboxOption {
  value: string;
  label: string;
  /** Short text shown before the label, e.g. the project code. Also matched by the query. */
  hint?: string;
  keywords?: readonly string[];
  disabled?: boolean;
}

const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** 0 = a text starts with the query, 1 = a word of a text starts with it, 2 = a text contains it; undefined = no match. */
function scoreOf(option: ComboboxOption, query: string): number | undefined {
  const full = option.hint ? `${option.hint} ${option.label}` : '';
  const texts = [option.hint ?? '', option.label, full, ...(option.keywords ?? [])].map(fold).filter(Boolean);
  if (texts.some((t) => t.startsWith(query))) return 0;
  if (texts.some((t) => t.split(/[\s\-_/.,()]+/).some((w) => w.startsWith(query)))) return 1;
  if (texts.some((t) => t.includes(query))) return 2;
  return undefined;
}

/**
 * The options that match what was typed, best first: a code or name that starts with the query, then a word that starts
 * with it, then any text containing it; equal scores keep their given order. Case and accents are ignored. An empty
 * query keeps every option.
 */
export function rankOptions(options: readonly ComboboxOption[], rawQuery: string): ComboboxOption[] {
  const query = fold(rawQuery);
  if (query === '') return [...options];
  return options
    .map((option, index) => ({ option, index, score: scoreOf(option, query) }))
    .filter((x): x is { option: ComboboxOption; index: number; score: number } => x.score !== undefined)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((x) => x.option);
}

/**
 * The first `limit` options, and the chosen one after them when it ranks lower: what is chosen is always in the list.
 * `positions` are the places (from 1) of the options shown in the whole list.
 */
export function firstOptions(ranked: readonly ComboboxOption[], value: string, limit: number): { shown: readonly ComboboxOption[]; positions: readonly number[] } {
  const first = ranked.slice(0, limit);
  const positions = first.map((_, i) => i + 1);
  const at = ranked.length > limit ? ranked.findIndex((o) => o.value === value) : -1;
  const chosen = at >= limit ? ranked[at] : undefined;
  return chosen ? { shown: [...first, chosen], positions: [...positions, at + 1] } : { shown: first, positions };
}
