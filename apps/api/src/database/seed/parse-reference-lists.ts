import { parseCsv } from './csv';

/**
 * Reads the template's Lists data from docs/data/reference/sd-lists.csv and ms-lists.csv (the Lists sheet of the
 * unified templates, one row per list entry, side-by-side blocks) and the disciplines from disciplines.csv (D48: the
 * 9 company disciplines and their variant codes). Pure: no file or database access.
 *
 * Column blocks (0-based): 0-4 Seq, Category, Group, Group Code, Default Discipline (46 categories);
 * 5-7 MS Category, Material Item, Group Code (191 items); 9-11 status Code, Description, Next Action.
 * The Lists sheet's own discipline block (13-14) carries the old template codes; they are variants in disciplines.csv,
 * so a category's Default Discipline is resolved to its discipline code (STR -> STU).
 * disciplines.csv: Code, Name, Variants (separated by ';'), Fallback (Y for exactly one: the discipline an unknown or
 * missing value counts as, OT).
 */
export interface ParsedDiscipline {
  readonly code: string;
  readonly name: string;
  readonly variants: readonly string[];
  readonly fallback: boolean;
}
export interface ParsedGroup {
  readonly code: string;
  readonly name: string;
}
export interface ParsedCategory {
  readonly seqCode: string;
  readonly name: string;
  readonly groupName: string;
  readonly defaultDiscipline: string;
}
export interface ParsedMaterialItem {
  readonly name: string;
  readonly category: string;
}
export interface ParsedStatusCode {
  readonly code: string;
  readonly description: string;
  readonly nextAction: string | null;
}
export interface ParsedReferenceLists {
  readonly disciplines: readonly ParsedDiscipline[];
  readonly groups: readonly ParsedGroup[];
  readonly categories: readonly ParsedCategory[];
  readonly materialItems: readonly ParsedMaterialItem[];
  readonly statusCodes: readonly ParsedStatusCode[];
}

const cell = (row: readonly string[], index: number): string => (row[index] ?? '').trim();

function dataRows(csv: string): string[][] {
  return parseCsv(csv)
    .slice(1)
    .filter((row) => row.some((value) => value.trim() !== ''));
}

function unique<T>(items: readonly T[], keyOf: (item: T) => string, label: string): T[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) throw new Error(`Duplicate ${label}: ${key}`);
    seen.set(key, item);
  }
  return [...seen.values()];
}

function parseCategories(rows: readonly string[][]): { categories: ParsedCategory[]; groups: ParsedGroup[] } {
  const categories = rows
    .filter((row) => cell(row, 1) !== '')
    .map((row) => ({
      seqCode: cell(row, 0),
      name: cell(row, 1),
      groupName: cell(row, 2),
      defaultDiscipline: cell(row, 4),
    }));
  const groupCodes = new Map<string, string>();
  for (const row of rows) {
    if (cell(row, 2) !== '' && !groupCodes.has(cell(row, 2))) groupCodes.set(cell(row, 2), cell(row, 3));
  }
  const groups = [...groupCodes].map(([name, code]) => ({ name, code }));
  return { categories: unique(categories, (c) => c.name, 'category'), groups };
}

/** The disciplines, variants and fallback; a code or variant may appear once only (case-insensitive). */
export function parseDisciplines(disciplinesCsv: string): ParsedDiscipline[] {
  const disciplines = dataRows(disciplinesCsv).map((row) => ({
    code: cell(row, 0),
    name: cell(row, 1),
    variants: cell(row, 2)
      .split(';')
      .map((variant) => variant.trim())
      .filter((variant) => variant !== ''),
    fallback: cell(row, 3).toUpperCase() === 'Y',
  }));
  if (disciplines.filter((d) => d.fallback).length !== 1) throw new Error('Exactly one fallback discipline is required');
  unique(
    disciplines.flatMap((d) => [d.code, ...d.variants]),
    (code) => code.toUpperCase(),
    'discipline code or variant',
  );
  return disciplines;
}

/** Code or variant (case-insensitive) -> discipline code. */
function disciplineResolver(disciplines: readonly ParsedDiscipline[]): (code: string) => string | undefined {
  const byCode = new Map<string, string>();
  for (const d of disciplines) {
    for (const code of [d.code, ...d.variants]) byCode.set(code.toUpperCase(), d.code);
  }
  return (code) => byCode.get(code.toUpperCase());
}

export function parseReferenceLists(sdCsv: string, msCsv: string, disciplinesCsv: string): ParsedReferenceLists {
  const sdRows = dataRows(sdCsv);
  const msRows = dataRows(msCsv);
  const disciplines = parseDisciplines(disciplinesCsv);
  const resolve = disciplineResolver(disciplines);
  const parsed = parseCategories(sdRows);
  const groups = parsed.groups;
  const categories = parsed.categories.map((c) => ({
    ...c,
    defaultDiscipline: must(resolve(c.defaultDiscipline), `Category ${c.name}: unknown default discipline ${c.defaultDiscipline}`),
  }));
  const statusCodes = unique(
    sdRows
      .filter((row) => cell(row, 9) !== '')
      .map((row) => ({
        code: cell(row, 9),
        description: cell(row, 10),
        nextAction: cell(row, 11) === '' ? null : cell(row, 11),
      })),
    (s) => s.code,
    'status code',
  );
  const materialItems = unique(
    msRows
      .filter((row) => cell(row, 6) !== '')
      .map((row) => ({ name: cell(row, 6), category: cell(row, 5) })),
    (m) => m.name,
    'material item',
  );

  assertConsistent({ categories, groups, materialItems });
  return { disciplines, groups, categories, materialItems, statusCodes };
}

function assertConsistent(lists: {
  categories: readonly ParsedCategory[];
  groups: readonly ParsedGroup[];
  materialItems: readonly ParsedMaterialItem[];
}): void {
  const categoryNames = new Set(lists.categories.map((c) => c.name));
  const groupNames = new Set(lists.groups.map((g) => g.name));
  for (const c of lists.categories) {
    if (!groupNames.has(c.groupName)) throw new Error(`Category ${c.name}: unknown group ${c.groupName}`);
  }
  for (const m of lists.materialItems) {
    if (!categoryNames.has(m.category)) throw new Error(`Material item ${m.name}: unknown category ${m.category}`);
  }
}

function must(value: string | undefined, message: string): string {
  if (value === undefined) throw new Error(message);
  return value;
}
