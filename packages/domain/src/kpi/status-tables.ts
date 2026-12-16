import { UNKNOWN_CLASSIFICATION, type Status } from '../codes';
import type { EvaluatedRow } from '../evaluate/types';
import type { ProjectSettings } from '../project';
import { ratio } from '../ratio';
import { listKey } from '../rules/classification';
import { emptyTally, tallyOf, type Tally } from './tally';
import type { StatusByCategoryRow, StatusByGroupRow, StatusShare, StatusTableRow } from './types';

/** Count and share of each status over a tally's total. */
export function sharesOf(t: Tally, settings: ProjectSettings, statuses: readonly Status[]): StatusShare[] {
  return statuses.map((status) => {
    const count = t.statuses[status] ?? 0;
    const description = settings.statusCodes.find((s) => s.code === status)?.description ?? status;
    return { status, description, count, rate: ratio(count, t.total) };
  });
}

interface Line {
  readonly key: string;
  readonly label: string;
}

/** The lines of one table: those of the Lists sheet in its order, then what else the rows hold, by name. */
function linesOf(configured: readonly string[], rows: ReadonlyMap<string, readonly EvaluatedRow[]>, labelOf: (e: EvaluatedRow) => string): Line[] {
  const listed = new Map(configured.map((label) => [listKey(label), label] as const).reverse());
  const order = [...new Set(configured.map(listKey))].map((key) => ({ key, label: listed.get(key) ?? key }));
  const others = [...rows].flatMap(([key, [first]]) => (listed.has(key) || first === undefined ? [] : [{ key, label: labelOf(first) }]));
  return [...order, ...others.sort((a, b) => Number(a.label === UNKNOWN_CLASSIFICATION) - Number(b.label === UNKNOWN_CLASSIFICATION) || a.label.localeCompare(b.label))];
}

function tableOf<T>(
  counted: readonly EvaluatedRow[],
  settings: ProjectSettings,
  source: { readonly configured: readonly string[]; readonly labelOf: (e: EvaluatedRow) => string },
  build: (line: StatusTableRow, label: string, rows: readonly EvaluatedRow[]) => T,
): T[] {
  const statuses = settings.statusCodes.map((s) => s.code);
  const rowsOf = new Map<string, EvaluatedRow[]>();
  for (const e of counted) {
    const key = listKey(source.labelOf(e));
    const rows = rowsOf.get(key);
    if (rows === undefined) rowsOf.set(key, [e]);
    else rows.push(e);
  }
  return linesOf(source.configured, rowsOf, source.labelOf).map(({ key, label }) => {
    const rows = rowsOf.get(key) ?? [];
    const tally = rows.length === 0 ? emptyTally() : tallyOf(rows);
    const line = { total: tally.total, statuses: sharesOf(tally, settings, statuses), overdue: tally.overdue, approvalRate: ratio(tally.categories.APPROVED, tally.total) };
    return build(line, label, rows);
  });
}

/** The template's table "Status by group" (docs/05 section 5). */
export const statusByGroup = (counted: readonly EvaluatedRow[], settings: ProjectSettings): StatusByGroupRow[] =>
  tableOf(counted, settings, { configured: settings.categories.map((c) => c.group), labelOf: (e) => e.classification.group }, (line, group) => ({
    group,
    groupCode: settings.categories.find((c) => listKey(c.group) === listKey(group))?.groupCode ?? null,
    ...line,
  }));

/** The template's table "Status by category" (Shop Drawing dashboard). */
export const statusByCategory = (counted: readonly EvaluatedRow[], settings: ProjectSettings): StatusByCategoryRow[] =>
  tableOf(counted, settings, { configured: settings.categories.map((c) => c.name), labelOf: (e) => e.classification.category }, (line, category) => ({ category, ...line }));
