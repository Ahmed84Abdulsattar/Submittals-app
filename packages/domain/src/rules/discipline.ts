import { UNKNOWN_CLASSIFICATION } from '../codes';
import type { DisciplineDefinition } from '../project';
import { listKey } from './list-key';

type Disciplines = readonly DisciplineDefinition[];

/** How a discipline value was resolved (D48, ADR-0017). */
export interface DisciplineResolution {
  /** Canonical code, e.g. "STU" for "str"; the fallback (OT) when the value is blank or unknown. */
  readonly code: string;
  /** EXACT: the value is a canonical code or one of its variants; BLANK: no value; UNKNOWN: a value nothing matches. */
  readonly match: 'EXACT' | 'BLANK' | 'UNKNOWN';
}

function matches(definition: DisciplineDefinition, key: string): boolean {
  if (listKey(definition.code) === key) return true;
  return (definition.variants ?? []).some((variant) => listKey(variant) === key);
}

/** Code of the catch-all discipline (OT in unified v1), or "?" when the reference set has none. */
export function fallbackDiscipline(disciplines: Disciplines): string {
  return disciplines.find((d) => d.fallback === true)?.code ?? UNKNOWN_CLASSIFICATION;
}

/**
 * Canonical discipline of a code from a file: case-insensitive, trimmed, spaces collapsed; matches the canonical code or
 * any of its variants (reference data, never a constant: CONTRIBUTING.md 4.7). Blank or unknown -> the fallback discipline.
 */
export function resolveDiscipline(
  value: string | null,
  disciplines: Disciplines,
): DisciplineResolution {
  if (value === null || value.trim() === '')
    return { code: fallbackDiscipline(disciplines), match: 'BLANK' };
  const key = listKey(value);
  const found = disciplines.find((d) => matches(d, key));
  return found === undefined
    ? { code: fallbackDiscipline(disciplines), match: 'UNKNOWN' }
    : { code: found.code, match: 'EXACT' };
}

/** A code or variant claimed by more than one discipline, or more than one fallback: reference data to fix. */
export interface DisciplineSetProblem {
  readonly kind: 'DUPLICATE_CODE' | 'MULTIPLE_FALLBACKS';
  /** The normalised code, or the fallback codes joined by ", ". */
  readonly value: string;
}

/** Checks a reference set: every code and variant maps to one discipline, at most one fallback. */
export function disciplineSetProblems(disciplines: Disciplines): DisciplineSetProblem[] {
  const owner = new Map<string, string>();
  const problems: DisciplineSetProblem[] = [];
  for (const d of disciplines) {
    for (const key of new Set([d.code, ...(d.variants ?? [])].map(listKey))) {
      const previous = owner.get(key);
      if (previous !== undefined && previous !== d.code)
        problems.push({ kind: 'DUPLICATE_CODE', value: key });
      else owner.set(key, d.code);
    }
  }
  const fallbacks = disciplines.filter((d) => d.fallback === true).map((d) => d.code);
  if (fallbacks.length > 1)
    problems.push({ kind: 'MULTIPLE_FALLBACKS', value: fallbacks.join(', ') });
  return problems;
}
