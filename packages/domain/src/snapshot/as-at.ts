import type { IsoDate } from '../dates';
import { refKeyOf } from '../rules/revision';
import type { SubmittalRowData } from '../submittal';

const isAfter = (date: IsoDate | null, day: IsoDate): boolean => date !== null && date > day;
const until = (date: IsoDate | null, day: IsoDate): IsoDate | null => (isAfter(date, day) ? null : date);

/** One row with everything dated after `day` taken out: an answer that had not come, a submission that had not gone. */
function rewound(row: SubmittalRowData, day: IsoDate): SubmittalRowData {
  const answered = !isAfter(row.dateReturned, day);
  return {
    ...row,
    dateReceivedFromSubcon: until(row.dateReceivedFromSubcon, day),
    dateSubmitted: until(row.dateSubmitted, day),
    dateReturned: until(row.dateReturned, day),
    dateSentToSubcon: until(row.dateSentToSubcon, day),
    consultantCode: answered ? row.consultantCode : null,
    drawings: answered ? row.drawings : row.drawings.map((d) => ({ ...d, status: 'UR' as const })),
    // The Excel knows only today's Overdue Days, so for a day in the past they are counted from the dates.
    overdueSource: 'CALCULATED',
  };
}

const keyOf = (row: SubmittalRowData): string => `${row.logType}|${refKeyOf(row.submittalRef)}`;

/** Lowest Rev. of each Ref. that still waited for its answer on that day: no later revision can have existed yet. */
function openRevisions(rows: readonly SubmittalRowData[]): Map<string, number> {
  const open = new Map<string, number>();
  for (const row of rows) {
    if (row.consultantCode !== null || row.dateReturned !== null) continue;
    open.set(keyOf(row), Math.min(open.get(keyOf(row)) ?? Number.POSITIVE_INFINITY, row.rev));
  }
  return open;
}

/** Whether the row stood in the log on that day, as far as its dates tell. */
function existed(now: SubmittalRowData, then: SubmittalRowData, open: ReadonlyMap<string, number>): boolean {
  if (then.dateSubmitted !== null || then.consultantCode !== null) return true;
  if (now.rev > 0 && now.rev > (open.get(keyOf(now)) ?? now.rev)) return false;
  const submittedLater = now.dateSubmitted !== null;
  return !submittedLater || (now.rev === 0 && now.plannedSubmissionDate !== null);
}

/**
 * The log of one project as it stood at the end of `day`, worked back from the dates of its rows (docs/05 §20): effective
 * values, every log, every revision, active rows only. Same order as `rows`; null = the row was not in the log yet.
 *
 * - submitted after that day: a first submission with a planned date counts as planned (not submitted); without one, and
 *   for a resubmission, the row was not there yet, so the revision before it is the latest one;
 * - answered after that day: still under review;
 * - rows whose dates do not tell (a code without a return date, no dates at all) stay as they are.
 */
export function rowsAsAt(rows: readonly SubmittalRowData[], day: IsoDate): (SubmittalRowData | null)[] {
  const then = rows.map((row) => rewound(row, day));
  const open = openRevisions(then);
  return rows.map((now, i) => {
    const past = then[i];
    return past !== undefined && existed(now, past, open) ? past : null;
  });
}
