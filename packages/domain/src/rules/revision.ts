import type { LogType, RevisionState, Status } from '../codes';
import type { SubmittalRowData } from '../submittal';

type StatusFields = Pick<
  SubmittalRowData,
  'consultantCode' | 'dateSubmitted' | 'plannedSubmissionDate'
>;

/**
 * Status (docs/05 §4 rule 2, the template's Status formula): the consultant code if entered; else UR when Date Submitted
 * is filled; else NS when Planned Submission Date is filled; else null (counted in the Total only).
 */
export function statusOf(row: StatusFields): Status | null {
  if (row.consultantCode !== null) return row.consultantCode;
  if (row.dateSubmitted !== null) return 'UR';
  if (row.plannedSubmissionDate !== null) return 'NS';
  return null;
}

/** Comparison key of a Submittal Ref. No.: trimmed, spaces collapsed, upper-case (Excel COUNTIFS is case-insensitive). */
export function refKeyOf(submittalRef: string): string {
  return submittalRef.trim().replace(/\s+/g, ' ').toUpperCase();
}

/** A submittal whatever its revision: what an issue or a list of refs points to. */
export interface SubmittalRefOf {
  readonly projectId: string;
  readonly logType: LogType;
  readonly submittalRef: string;
}

/** Equal for every revision and every spelling (case, spaces) of the same Ref. in one log of one project. */
export const submittalKeyOf = ({ projectId, logType, submittalRef }: SubmittalRefOf): string =>
  `${projectId}|${logType}|${refKeyOf(submittalRef)}`;

type RevisionFields = Pick<
  SubmittalRowData,
  'logType' | 'submittalRef' | 'rev' | 'consultantCode' | 'retired'
>;

/** Equal for the revisions that belong together: same log type and Ref. No., retired legacy rows among themselves. */
export function revisionGroupOf(row: Pick<RevisionFields, 'logType' | 'submittalRef' | 'retired'>): string {
  return [row.logType, row.retired ? 'retired' : 'active', refKeyOf(row.submittalRef)].join('|');
}

/**
 * Revision state of every row (docs/05 §4 rule 1, the template's L/S formula), same order as `rows`:
 * X when the consultant code is TR; else S when another row of the same Ref. No. (same log type) has a higher Rev.;
 * else L. A TR row at a higher Rev. still supersedes the lower ones. Duplicates of the highest Rev. are all L.
 * Pass every row of one project (all source files; legacy SD rows already combined, ADR-0011 A2). Retired legacy rows
 * are compared only among themselves, so history never supersedes the unified file.
 */
export function revisionStatesOf(rows: readonly RevisionFields[]): RevisionState[] {
  const highest = new Map<string, number>();
  for (const row of rows) {
    const key = revisionGroupOf(row);
    highest.set(key, Math.max(highest.get(key) ?? Number.NEGATIVE_INFINITY, row.rev));
  }
  return rows.map((row) => revisionStateOf(row, highest.get(revisionGroupOf(row)) ?? row.rev));
}

/** How many submittals the rows hold, counted as every KPI counts them: the latest revision of each Ref. No. only. */
export const countLatest = (rows: readonly RevisionFields[]): number =>
  revisionStatesOf(rows).filter((state) => state === 'L').length;

/** State of one row, given the highest Rev. of its Ref. No. */
export function revisionStateOf(
  row: Pick<SubmittalRowData, 'rev' | 'consultantCode'>,
  highestRev: number,
): RevisionState {
  if (row.consultantCode === 'TR') return 'X';
  return row.rev < highestRev ? 'S' : 'L';
}
