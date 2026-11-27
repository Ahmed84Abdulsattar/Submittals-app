import { cellText } from '../cells';
import type { Grid } from '../sheet-reader';
import { BUILTIN_LISTS_TUPLES } from './builtin-lists-data';
import type { ReferenceLists } from './lists-types';
import { normaliseHeader } from './match-headers';
import { lookupKey } from './values';

const T = BUILTIN_LISTS_TUPLES;

/**
 * Built-in v1 lists (generated from docs/data/reference/): the fallback when a workbook has no readable Lists sheet.
 * Location lists are empty here: they belong to a project, so no LOCATION_NOT_IN_LIST check runs without the workbook's own.
 */
export const BUILTIN_LISTS: ReferenceLists = {
  categories: T.categories.map(([, name = '', group = '', groupCode = '', defaultDiscipline = '']) => ({ name, group, groupCode, defaultDiscipline })),
  materialItems: T.materialItems.map(([category = '', name = '']) => ({ name, category })),
  disciplines: T.disciplines.map(([code = '', name = '']) => ({ code, name })),
  statuses: T.statuses.map(([code = '', description = '', nextAction = '']) => ({ code, description, nextAction })),
  locations: { location1: [], location2: [], location3: [] },
  latestSuperseded: T.latestSuperseded,
  yesNo: T.yesNo,
  sustainability: T.sustainability,
  levelCodes: T.levelCodes,
};

interface HeaderCell {
  readonly column: number;
  readonly key: string;
}

/** Row 1 header cells with their normalised text. */
function headerCells(grid: Grid): HeaderCell[] {
  const cells: HeaderCell[] = [];
  (grid.rows[0] ?? []).forEach((cell, column) => {
    const text = cellText(cell);
    if (text !== null) cells.push({ column, key: normaliseHeader(text) });
  });
  return cells;
}

/** Column of the first header run that equals `keys` side by side (headers repeat, so letters are never used). */
function findRun(cells: readonly HeaderCell[], keys: readonly string[]): number | null {
  const hit = cells.find((c, i) => keys.every((k, j) => cells[i + j]?.key === k && cells[i + j]?.column === c.column + j));
  return hit ? hit.column : null;
}

/** Rows of one block: `width` columns from `start`, until the first row whose first two cells are blank. */
function readRows(grid: Grid, start: number, width: number): string[][] {
  const rows: string[][] = [];
  for (let r = 1; r < grid.rows.length; r++) {
    const cells = Array.from({ length: width }, (_, j) => cellText(grid.rows[r]?.[start + j] ?? null) ?? '');
    if (cells[0] === '' && cells[1] === '') break;
    rows.push(cells);
  }
  return rows;
}

function singleValues(grid: Grid, column: number): string[] {
  const values: string[] = [];
  for (let r = 1; r < grid.rows.length; r++) {
    const text = cellText(grid.rows[r]?.[column] ?? null);
    if (text === null) break;
    values.push(text);
  }
  return values;
}

function column(grid: Grid, cells: readonly HeaderCell[], prefix: string): string[] {
  const hit = cells.find((c) => c.key.startsWith(prefix));
  return hit ? singleValues(grid, hit.column) : [];
}

/**
 * Reads the `Lists` sheet by block. Returns null when no category block can be found: the caller then warns
 * LISTS_SHEET_MISSING and uses the built-in lists.
 */
export function readLists(grid: Grid | undefined): ReferenceLists | null {
  if (!grid) return null;
  const cells = headerCells(grid);
  const catStart = findRun(cells, ['seq', 'category', 'group', 'group code', 'default discipline']);
  if (catStart === null) return null;
  const itemStart = findRun(cells, ['category', 'material item', 'group code']);
  const statusStart = findRun(cells, ['code', 'description', 'next action']);
  const discStart = findRun(cells, ['discipline', 'description']);
  return {
    categories: readRows(grid, catStart, 5).map(([, name = '', group = '', groupCode = '', defaultDiscipline = '']) => (
      { name, group, groupCode, defaultDiscipline }
    )),
    materialItems: itemStart === null ? [] : readRows(grid, itemStart, 2).map(([category = '', name = '']) => ({ name, category })),
    disciplines: discStart === null ? BUILTIN_LISTS.disciplines : readRows(grid, discStart, 2).map(([code = '', name = '']) => ({ code, name })),
    statuses: statusStart === null ? BUILTIN_LISTS.statuses : readRows(grid, statusStart, 3).map(([code = '', description = '', nextAction = '']) => (
      { code, description, nextAction }
    )),
    locations: {
      location1: column(grid, cells, 'location 1'),
      location2: column(grid, cells, 'location 2'),
      location3: column(grid, cells, 'location 3'),
    },
    latestSuperseded: column(grid, cells, 'latest'),
    yesNo: column(grid, cells, 'y/n'),
    sustainability: column(grid, cells, 'sustainability'),
    levelCodes: column(grid, cells, 'level codes'),
  };
}

/** Case/space-insensitive membership test for Lists values. */
export function inList(list: readonly string[], value: string): boolean {
  const key = lookupKey(value);
  return list.some((v) => lookupKey(v) === key);
}
