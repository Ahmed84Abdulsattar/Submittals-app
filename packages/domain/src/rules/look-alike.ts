import type { SubcontractorAlias } from '../project';
import { NO_SUBCONTRACTOR } from '../codes';
import { subcontractorIdentities } from './subcontractor-alias';
import { subcontractorKey } from './subcontractor-key';

/** Two names that count as two subcontractors and are probably one: a proposal, an admin decides (ADR-0015 A2). */
export interface LookAlike {
  /** The rarer spelling, with the rows that carry it. */
  readonly name: string;
  readonly rows: number;
  readonly like: string;
  readonly likeRows: number;
}

/** Words that say what kind of firm it is, not which one: "Gulf Steel" and "Gulf Steel Trading". */
const GENERIC = new Set(['trading', 'contracting', 'contractor', 'contractors', 'general', 'group', 'services', 'works', 'industries', 'international', 'uae', 'dubai']);
const MIN_LETTERS = 5;
/** One slip in a short name, two in a long one. */
const slipsAllowed = (length: number): number => (length >= 12 ? 2 : 1);

/** Letters that have to be added, dropped, changed or swapped with their neighbour to turn `a` into `b`. */
function slips(a: string, b: string): number {
  let [older, previous] = [[] as number[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min((previous[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, (older[j - 2] ?? 0) + 1);
      row.push(best);
    }
    [older, previous] = [previous, row];
  }
  return previous[b.length] ?? 0;
}

const digitsOf = (key: string): string => key.replace(/\D/gu, '');
const coreOf = (name: string): string =>
  subcontractorKey(name.split(/\s+/u).filter((w) => !GENERIC.has(subcontractorKey(w))).join(' '));

interface Firm {
  readonly key: string;
  readonly core: string;
  readonly name: string;
  readonly rows: number;
}

function alike(a: Firm, b: Firm): boolean {
  const shorter = Math.min(a.key.length, b.key.length);
  if (shorter < MIN_LETTERS || digitsOf(a.key) !== digitsOf(b.key)) return false;
  if (a.core === b.core) return a.core.length >= MIN_LETTERS;
  const allowed = slipsAllowed(shorter);
  return Math.abs(a.key.length - b.key.length) <= allowed && slips(a.key, b.key) <= allowed;
}

/**
 * The pairs among the names of a project, most rows first. Names that count as one already (spelling rules, or merged by
 * hand) are one firm here, shown with its most frequent spelling.
 */
export function lookAlikeSubcontractors(names: readonly (string | null)[], aliases: readonly SubcontractorAlias[] = []): LookAlike[] {
  const identify = subcontractorIdentities(aliases);
  const spellings = new Map<string, Map<string, number>>();
  for (const name of names) {
    const { key } = identify(name);
    if (name === null || key === subcontractorKey(NO_SUBCONTRACTOR)) continue;
    const of = spellings.get(key) ?? new Map<string, number>();
    spellings.set(key, of.set(name, (of.get(name) ?? 0) + 1));
  }
  const firms = [...spellings].map(([key, of]): Firm => {
    const [name = ''] = [...of].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
    return { key, name, core: coreOf(name), rows: [...of.values()].reduce((a, b) => a + b, 0) };
  });
  firms.sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
  return firms
    .flatMap((like, i) => firms.slice(i + 1).filter((f) => alike(like, f)).map((f) => ({ name: f.name, rows: f.rows, like: like.name, likeRows: like.rows })))
    .sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
}
