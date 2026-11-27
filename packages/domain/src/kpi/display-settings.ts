import type { ProjectSettings } from '../project';
import { listKey } from '../rules/classification';

function union<T>(lists: readonly (readonly T[])[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of lists.flat()) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/**
 * Display lists for a portfolio: the union of the projects' code lists, first project's order first. Only labels and the
 * order of breakdowns come from here; every rule runs with each row's own project settings. The numeric settings
 * (review days, target) are the first project's and are not used for rules.
 */
export function mergeDisplaySettings(list: readonly ProjectSettings[]): ProjectSettings {
  const first = list[0];
  return {
    reviewDaysRev0: first?.reviewDaysRev0 ?? 0,
    reviewDaysResubmission: first?.reviewDaysResubmission ?? 0,
    rejectionTarget: first?.rejectionTarget ?? 0,
    statusCodes: union(
      list.map((s) => s.statusCodes),
      (s) => s.code,
    ),
    disciplines: union(
      list.map((s) => s.disciplines),
      (d) => listKey(d.code),
    ),
    categories: union(
      list.map((s) => s.categories),
      (c) => listKey(c.name),
    ),
    materialItems: [],
    locations: {
      location1: union(
        list.map((s) => s.locations.location1),
        listKey,
      ),
      location2: union(
        list.map((s) => s.locations.location2),
        listKey,
      ),
      location3: union(
        list.map((s) => s.locations.location3),
        listKey,
      ),
    },
  };
}
