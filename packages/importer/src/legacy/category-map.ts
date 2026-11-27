import { lookupKey } from '../unified/values';
import { CATEGORY_MAP_A } from './category-map-a';
import { CATEGORY_MAP_B } from './category-map-b';

/** Marker value of the three i120 MEP categories (excluded from the import). */
export const OMITTED_MEP = 'Omitted (MEP)';

const BY_PROJECT = new Map<string, Map<string, string>>(
  Object.entries({ ...CATEGORY_MAP_A, ...CATEGORY_MAP_B }).map(([project, pairs]) => [
    project,
    new Map(pairs.map(([value, category]) => [lookupKey(value), category])),
  ]),
);

/** Unified Category (or OMITTED_MEP) for a legacy category value of a project; undefined when the value is not in the table. */
export function mapLegacyCategory(project: string, value: string): string | undefined {
  return BY_PROJECT.get(project)?.get(lookupKey(value));
}
