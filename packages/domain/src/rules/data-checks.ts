import type { EvaluatedRow } from '../evaluate/types';
import { titleOfRow, type SubmittalRowData } from '../submittal';
import type { RowWarningCode } from '../warnings';

/** Something to put right in the Excel itself (docs/05 section 18). The app never changes the file. */
export type DataCheckId =
  | 'CODE_WITHOUT_RETURN_DATE'
  | 'RETURN_DATE_WITHOUT_CODE'
  | 'CODE_WITHOUT_SUBMISSION_DATE'
  | 'NO_DATE_AT_ALL'
  | Exclude<RowWarningCode, 'CORRECTION_CONFLICT' | 'MIXED_DRAWING_STATUS' | 'MIXED_DRAWING_VALUES'>;

/** The order they are shown in: what makes the figures wrong first, then what only looks untidy. */
export const DATA_CHECK_IDS: readonly DataCheckId[] = [
  'CODE_WITHOUT_RETURN_DATE',
  'RETURN_DATE_WITHOUT_CODE',
  'CODE_WITHOUT_SUBMISSION_DATE',
  'NO_DATE_AT_ALL',
  'RETURNED_BEFORE_SUBMITTED',
  'DUPLICATE_REF_REV',
  'UNKNOWN_STATUS',
  'INVALID_REV',
  'INVALID_DATE',
  'FUTURE_DATE',
  'OVERDUE_MISSING',
  'FORMULA_ERROR',
  'INVALID_NUMBER',
  'UNKNOWN_CATEGORY',
  'UNKNOWN_MATERIAL_ITEM',
  'UNKNOWN_DISCIPLINE',
  'LOCATION_NOT_IN_LIST',
  'VALUE_NOT_IN_LIST',
  'VALUE_TRUNCATED',
];

/** Dates and code that do not fit together. A terminated row (TR) needs neither date. */
function dateChecks(row: SubmittalRowData): DataCheckId[] {
  const { consultantCode: code, dateSubmitted, dateReturned, plannedSubmissionDate } = row;
  const found: DataCheckId[] = [];
  if (code !== null && code !== 'TR') {
    if (dateReturned === null) found.push('CODE_WITHOUT_RETURN_DATE');
    if (dateSubmitted === null) found.push('CODE_WITHOUT_SUBMISSION_DATE');
  }
  if (code === null && dateReturned !== null) found.push('RETURN_DATE_WITHOUT_CODE');
  if (code === null && dateSubmitted === null && dateReturned === null && plannedSubmissionDate === null) found.push('NO_DATE_AT_ALL');
  return found;
}

/** Warnings about which revision counts matter on every row; the rest only on the latest one, the row that counts. */
const ON_EVERY_REVISION: readonly string[] = ['DUPLICATE_REF_REV', 'INVALID_REV'];

/**
 * What is wrong in one row of the Excel, in the order of `DATA_CHECK_IDS`. `excel`: the values as read, without the
 * corrections made in the app, because the file stays wrong until someone changes it. `warnings`: the codes of its last sync.
 */
export function dataChecksOf(excel: SubmittalRowData, ev: Pick<EvaluatedRow, 'revisionState'>, warnings: readonly string[]): DataCheckId[] {
  const latest = ev.revisionState === 'L';
  const found = new Set<string>(warnings.filter((w) => latest || ON_EVERY_REVISION.includes(w)));
  if (latest) for (const id of dateChecks(excel)) found.add(id);
  return DATA_CHECK_IDS.filter((id) => found.has(id));
}

/** A live row with what the checks need and where it stands in the Excel. */
export interface CheckableRow {
  readonly id: string;
  readonly excel: SubmittalRowData;
  readonly ev: Pick<EvaluatedRow, 'revisionState'>;
  readonly warnings: readonly string[];
  readonly fileName: string;
  readonly sheet: string;
}

export interface DataCheckItem {
  readonly id: string;
  readonly submittalRef: string;
  readonly rev: number;
  readonly title: string | null;
  readonly subcontractor: string | null;
  readonly fileName: string;
  readonly sheet: string;
  readonly excelRow: number | null;
}

export interface DataCheckResult {
  /** Rows with at least one mistake. */
  readonly rows: number;
  /** Only the checks that found something, each with its rows in the order given. */
  readonly groups: readonly { readonly id: DataCheckId; readonly items: readonly DataCheckItem[] }[];
}

/** Every check over the live rows of one log. */
export function checkRows(rows: readonly CheckableRow[]): DataCheckResult {
  const found = new Map<DataCheckId, DataCheckItem[]>(DATA_CHECK_IDS.map((id) => [id, []]));
  let wrong = 0;
  for (const { id, excel, ev, warnings, fileName, sheet } of rows) {
    const checks = dataChecksOf(excel, ev, warnings);
    if (checks.length > 0) wrong += 1;
    const { submittalRef, rev, subcontractor, sourceRow: excelRow } = excel;
    for (const check of checks)
      found.get(check)?.push({ id, submittalRef, rev, title: titleOfRow(excel), subcontractor, fileName, sheet, excelRow });
  }
  return { rows: wrong, groups: [...found].filter(([, items]) => items.length > 0).map(([id, items]) => ({ id, items })) };
}
