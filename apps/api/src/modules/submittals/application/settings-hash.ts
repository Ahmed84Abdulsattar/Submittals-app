import { createHash } from 'node:crypto';
import type { ProjectSettings } from '@innovo/domain';

/**
 * The JSON text of each list (categories, material items, disciplines...) by identity. The reference reader hands the
 * same list instances to every project of one reference set, and settings are never changed in place, so a list is
 * written out once, not once per project on every portfolio read.
 */
const jsonOfList = new WeakMap<object, string>();

function jsonOf(value: unknown): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const known = jsonOfList.get(value);
  if (known !== undefined) return known;
  const json = JSON.stringify(value);
  jsonOfList.set(value, json);
  return json;
}

/**
 * One value for everything a project's settings make the rules answer: part of the stamp of a cached log (ADR-0020) and
 * of a log's register index (ADR-0029). Equal settings, equal hash. The value is the sha256 of JSON.stringify(settings)
 * (so stored stamps stay valid), built from the lists' cached JSON instead of writing the whole settings out each time.
 */
export function settingsHashOf(settings: ProjectSettings): string {
  const hash = createHash('sha256').update('{');
  let first = true;
  for (const [key, value] of Object.entries(settings)) {
    if (value === undefined) continue;
    hash.update(`${first ? '' : ','}${JSON.stringify(key)}:`).update(jsonOf(value));
    first = false;
  }
  return hash.update('}').digest('base64');
}
