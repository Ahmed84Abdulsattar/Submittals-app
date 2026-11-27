import { listKey, resolveDiscipline, UNIFIED_V1_DISCIPLINES, type DisciplineDefinition } from '@innovo/domain';
import type { ReferenceLists } from './lists-types';
import type { FileWarning } from './types';

/**
 * Discipline reference data of an import (D48, ADR-0017): the template set's canonical disciplines with their variants
 * and fallback (OT). Passed in by the caller (the backend reads them from the reference set); the default is the domain's
 * unified-v1 seed, which mirrors docs/data/reference/disciplines.csv. Never the file's own Discipline table.
 */
export type Disciplines = readonly DisciplineDefinition[];

export const DEFAULT_DISCIPLINES: Disciplines = UNIFIED_V1_DISCIPLINES;

/** Row warning text of a discipline code that does not resolve (counted as the fallback, Others). */
export function unknownDisciplineMessage(value: string): string {
  return `Discipline '${value}' is not in the list; counted as Others`;
}

/** Category key -> the Default Discipline of the Lists that no canonical discipline or variant matches. */
export function unresolvedDefaults(lists: ReferenceLists, disciplines: Disciplines): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const c of lists.categories) {
    if (resolveDiscipline(c.defaultDiscipline, disciplines).match === 'UNKNOWN') out.set(listKey(c.name), c.defaultDiscipline.trim());
  }
  return out;
}

/** One file warning per distinct unresolved Default Discipline of the Lists, naming its categories (ADR-0017 A6). */
export function defaultDisciplineWarnings(lists: ReferenceLists, disciplines: Disciplines): FileWarning[] {
  const byValue = new Map<string, string[]>();
  for (const c of lists.categories) {
    if (resolveDiscipline(c.defaultDiscipline, disciplines).match !== 'UNKNOWN') continue;
    const value = c.defaultDiscipline.trim();
    byValue.set(value, [...(byValue.get(value) ?? []), c.name]);
  }
  return [...byValue].map(([value, categories]) => ({
    code: 'UNKNOWN_DEFAULT_DISCIPLINE',
    message: `Lists: Default Discipline '${value}' (${categories.join(', ')}) is not in the list; counted as Others`,
    names: categories,
  }));
}
