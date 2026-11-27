import type { ReferenceLists } from '@innovo/importer';
import { TEMPLATE_SAMPLE_LISTS } from '@innovo/importer/fixtures';

/**
 * D48: Default Discipline codes (Lists column E) one demo project's file spells its own way. Each resolves to a
 * canonical discipline through its variants (ST -> STU, LS -> LAN, lower-case id -> INT); FFE is unknown, so its rows
 * count as Others (OT) with an UNKNOWN_DISCIPLINE row warning to fix in Excel.
 */
export const DEMO_DISCIPLINE_SPELLINGS: Readonly<Record<string, string>> = {
  '1.09 Structural Steel': 'ST',
  '5.03 Hardscape': 'LS',
  '3.09 Joinery': 'id',
  '3.13 FF&E and Furnishings': 'FFE',
};

/** The template's sample Lists with some categories' Default Discipline spelled differently. */
export function listsWithSpellings(spellings: Readonly<Record<string, string>>): ReferenceLists {
  return {
    ...TEMPLATE_SAMPLE_LISTS,
    categories: TEMPLATE_SAMPLE_LISTS.categories.map((category) => ({
      ...category,
      defaultDiscipline: spellings[category.name] ?? category.defaultDiscipline,
    })),
  };
}
