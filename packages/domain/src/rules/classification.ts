import { UNKNOWN_CLASSIFICATION, usesShopDrawingTemplate } from '../codes';
import type { Classification } from '../evaluate/types';
import type { CategoryDefinition, ProjectSettings } from '../project';
import type { SubmittalRowData } from '../submittal';
import type { RowWarningCode } from '../warnings';
import { resolveDiscipline } from './discipline';
import { listKey } from './list-key';

type ClassificationFields = Pick<
  SubmittalRowData,
  'logType' | 'category' | 'materialItem' | 'sourceDiscipline'
>;
type Lists = Pick<ProjectSettings, 'categories' | 'materialItems' | 'disciplines'>;

export interface ClassificationResult {
  readonly classification: Classification;
  /** UNKNOWN_CATEGORY (SD / AB) / UNKNOWN_MATERIAL_ITEM (MS) / UNKNOWN_DISCIPLINE (a code no discipline knows). */
  readonly warnings: readonly RowWarningCode[];
  /** The code UNKNOWN_DISCIPLINE is about (category default or legacy source discipline, as written), else null. */
  readonly unresolvedDiscipline: string | null;
}

export { listKey };

type Named = { readonly name: string };

/**
 * D52: one lookup Map per Lists array (built on first use, dropped with the array), so a row costs one `listKey` instead
 * of one per entry. The first entry of a key wins, exactly like `Array.find`. Lists arrays are never mutated in place.
 */
const indexes = new WeakMap<readonly Named[], ReadonlyMap<string, Named>>();

function lookup<T extends Named>(list: readonly T[], name: string): T | undefined {
  let index = indexes.get(list);
  if (index === undefined) {
    const built = new Map<string, Named>();
    for (const entry of list) {
      const key = listKey(entry.name);
      if (!built.has(key)) built.set(key, entry);
    }
    indexes.set(list, built);
    index = built;
  }
  return index.get(listKey(name)) as T | undefined;
}

function findCategory(name: string | null, lists: Lists): CategoryDefinition | undefined {
  if (name === null || name.trim() === '') return undefined;
  return lookup(lists.categories, name);
}

function categoryOfItem(item: string | null, lists: Lists): string | null {
  if (item === null || item.trim() === '') return null;
  return lookup(lists.materialItems, item)?.category ?? null;
}

/**
 * Discipline, category and group of a row (docs/05 §4 rule 8): SD / AB from Category, MS from Material Item -> Category,
 * both via the project's Lists; unknown category / group -> "?" with a warning. The discipline code (the category's
 * default, else the legacy source Discipline column) is resolved to one of the canonical disciplines through their
 * variants (D48, ADR-0017): no code -> the fallback (OT); a code nothing matches -> the fallback + UNKNOWN_DISCIPLINE.
 */
export function classificationOf(row: ClassificationFields, lists: Lists): ClassificationResult {
  const warnings: RowWarningCode[] = [];
  const sdTemplate = usesShopDrawingTemplate(row.logType);
  const categoryName = sdTemplate ? row.category : categoryOfItem(row.materialItem, lists);
  const category = findCategory(categoryName, lists);
  if (category === undefined)
    warnings.push(sdTemplate ? 'UNKNOWN_CATEGORY' : 'UNKNOWN_MATERIAL_ITEM');
  const code = category?.defaultDiscipline ?? row.sourceDiscipline;
  const discipline = resolveDiscipline(code, lists.disciplines);
  if (discipline.match === 'UNKNOWN') warnings.push('UNKNOWN_DISCIPLINE');
  return {
    classification: {
      discipline: discipline.code,
      category: category?.name ?? UNKNOWN_CLASSIFICATION,
      group: category?.group ?? UNKNOWN_CLASSIFICATION,
      groupCode: category?.groupCode ?? null,
    },
    warnings,
    unresolvedDiscipline: discipline.match === 'UNKNOWN' ? code : null,
  };
}
