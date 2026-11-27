import type { ReactNode } from 'react';
import type { IconName } from '../../icons/icon';

/** A sub-action of an item, shown with Tab (a project's Register, Progress, Settings). */
export interface CommandAction {
  id: string;
  label: string;
  icon?: IconName;
}

export interface CommandItem {
  id: string;
  /** Id of its `CommandGroup`. */
  group: string;
  label: string;
  /** Muted text after the label (project name, file date). Also searched. */
  detail?: string;
  /** Extra search words (not shown). */
  keywords?: readonly string[];
  icon?: IconName;
  /** Leading visual in place of the icon (wins over `icon`), e.g. a 28 px decorative ProjectThumb (D43). */
  leading?: ReactNode;
  /** Trailing content, e.g. a StatusChip and the project code of a submittal. */
  trailing?: ReactNode;
  /** Shortcut hint shown at the row end, e.g. "g d". */
  shortcut?: string;
  /** Values per token kind, e.g. { project: 'i128', status: 'C' }. A chip of a kind keeps only items with that value. */
  facets?: Readonly<Record<string, string>>;
  /** Sub-actions: Tab on the highlighted item lists them. */
  actions?: readonly CommandAction[];
  disabled?: boolean;
}

export interface CommandGroup {
  id: string;
  /** Shown as an 11 / 600 caps overline. */
  label: string;
  /** Items already filtered by the caller (server search): shown as given, no text or chip filter here. */
  prefiltered?: boolean;
  /** Listed while the input is empty (Jump to, Actions). Default false: empty input shows Recent. */
  showWhenEmpty?: boolean;
  /** Most rows shown. Default 8. */
  limit?: number;
}

/** A domain token turned into a chip: a project code or a status letter. */
export interface CommandToken {
  kind: string;
  value: string;
  /** Chip text; default the value. */
  label?: string;
}

/** Known tokens of one kind. Project codes: case-insensitive. Status letters: case-sensitive ("C", not "c"). */
export interface TokenVocabulary {
  kind: string;
  /** Accessible name of the kind, e.g. "Project", "Status". */
  label: string;
  values: readonly { value: string; label?: string }[];
  caseSensitive?: boolean;
}

export interface CommandSelection {
  item: CommandItem;
  action?: CommandAction;
  /** Free text left after the chips. */
  query: string;
  tokens: readonly CommandToken[];
}

export interface PaletteSection {
  id: string;
  label: string;
  items: readonly CommandItem[];
}

const norm = (s: string) => s.toLowerCase();

/** Fuzzy score of one query word in a text, or null: substring beats subsequence, word starts and runs score more. */
export function fuzzyScore(word: string, text: string): number | null {
  const q = norm(word);
  const t = norm(text);
  if (!q) return 0;
  const at = t.indexOf(q);
  if (at >= 0) return 100 + (at === 0 || /[\s\-_/.]/.test(t[at - 1] ?? '') ? 50 : 0) - Math.min(at, 40);
  let score = 0;
  let ti = 0;
  let prev = -2;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return null;
    score += 1 + (found === prev + 1 ? 5 : 0) + (found === 0 || /[\s\-_/.]/.test(t[found - 1] ?? '') ? 8 : 0);
    prev = found;
    ti = found + 1;
  }
  return score;
}

/** Every word must match the label, detail or a keyword; the item scores the sum of its best matches. */
export function scoreItem(item: CommandItem, query: string): number | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const fields = [item.label, item.detail ?? '', ...(item.keywords ?? [])];
  let total = 0;
  for (const word of words) {
    const scores = fields
      .map((f, i) => {
        const s = fuzzyScore(word, f);
        return s === null ? null : i === 0 ? s * 1.2 : s;
      })
      .filter((s): s is number => s !== null);
    if (scores.length === 0) return null;
    total += Math.max(...scores);
  }
  return total;
}

function passesTokens(item: CommandItem, tokens: readonly CommandToken[]): boolean {
  return tokens.every((t) => {
    const v = item.facets?.[t.kind];
    return v !== undefined && norm(v) === norm(t.value);
  });
}

function filterGroup(group: CommandGroup, items: readonly CommandItem[], query: string, tokens: readonly CommandToken[]) {
  const own = items.filter((i) => i.group === group.id);
  if (group.prefiltered) return own;
  const scored = own
    .filter((i) => passesTokens(i, tokens))
    .map((item, order) => ({ item, order, score: query.trim() ? scoreItem(item, query) : 0 }))
    .filter((s): s is { item: CommandItem; order: number; score: number } => s.score !== null);
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.item);
}

/** The sections to list: Recent while empty, else the groups in their order with their best matches first. */
export function buildSections(
  groups: readonly CommandGroup[],
  items: readonly CommandItem[],
  query: string,
  tokens: readonly CommandToken[],
  recent: readonly CommandItem[] = [],
  recentLabel = 'Recent',
): PaletteSection[] {
  const empty = !query.trim() && tokens.length === 0;
  const sections: PaletteSection[] = [];
  if (empty && recent.length > 0) sections.push({ id: '__recent', label: recentLabel, items: recent.slice(0, 5) });
  for (const g of groups) {
    if (empty && !g.showWhenEmpty) continue;
    const list = filterGroup(g, items, query, tokens).slice(0, g.limit ?? 8);
    if (list.length > 0) sections.push({ id: g.id, label: g.label, items: list });
  }
  return sections;
}

function findToken(word: string, vocabulary: readonly TokenVocabulary[]): CommandToken | null {
  for (const v of vocabulary) {
    const hit = v.values.find((x) => (v.caseSensitive ? x.value === word : norm(x.value) === norm(word)));
    if (hit) return { kind: v.kind, value: hit.value, label: hit.label };
  }
  return null;
}

/**
 * Turns every complete word (followed by a space) that is a known token into a chip: "i128 C facade" → chips
 * i128 and C, text "facade". One chip per kind: a new one replaces the old. The word being typed stays text.
 */
export function extractTokens(
  text: string,
  tokens: readonly CommandToken[],
  vocabulary: readonly TokenVocabulary[],
): { text: string; tokens: CommandToken[] } {
  const parts = text.split(/(\s+)/);
  let next = [...tokens];
  const kept: string[] = [];
  parts.forEach((part, i) => {
    const complete = i < parts.length - 1;
    const token = complete && part.trim() ? findToken(part, vocabulary) : null;
    if (token) next = [...next.filter((t) => t.kind !== token.kind), token];
    else kept.push(part);
  });
  const cleaned = kept.join('').replace(/^\s+/, '').replace(/\s{2,}/g, ' ');
  return { text: cleaned, tokens: next };
}

/** Flat list of selectable rows in display order (keyboard moves along it). */
export const flatten = (sections: readonly PaletteSection[]) => sections.flatMap((s) => s.items.filter((i) => !i.disabled));
