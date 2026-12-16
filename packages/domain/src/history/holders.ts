import type { ConsultantCode } from '../codes';
import { daysBetween, type IsoDate } from '../dates';

/** Who has the submittal in hand. */
export type Holder = 'SUBCONTRACTOR' | 'CONTRACTOR' | 'CONSULTANT';

/** The dates of one revision, effective values. The two subcontractor dates exist on Material logs only. */
export interface RevisionDates {
  readonly rev: number;
  readonly dateReceivedFromSubcon: IsoDate | null;
  readonly dateSubmitted: IsoDate | null;
  readonly dateReturned: IsoDate | null;
  readonly dateSentToSubcon: IsoDate | null;
  readonly consultantCode: ConsultantCode | null;
}

export interface HolderStage {
  readonly rev: number;
  readonly holder: Holder;
  readonly from: IsoDate;
  /** Null while they still have it. */
  readonly to: IsoDate | null;
  /** Calendar days, up to today while open. */
  readonly days: number;
}

interface Mark {
  readonly rev: number;
  readonly date: IsoDate;
  /** Null: the review ended here, or who had it from here is not known. */
  readonly holder: Holder | null;
}

/** C and D come back for another round; every other code ends the review. */
const isFinal = (code: ConsultantCode | null): boolean => code !== null && code !== 'C' && code !== 'D';

/** Answered, but the log has no usable return date: nobody knows how long the consultant had it, so it is not counted. */
function isAnswerUndated({ consultantCode, dateReturned, dateSubmitted }: RevisionDates): boolean {
  if (consultantCode === null) return false;
  return dateReturned === null || (dateSubmitted !== null && dateReturned < dateSubmitted);
}

function marksOf(r: RevisionDates): Mark[] {
  const done = isFinal(r.consultantCode);
  const marks: [IsoDate | null, Holder | null][] = [
    [r.dateReceivedFromSubcon, 'CONTRACTOR'],
    [r.dateSubmitted, isAnswerUndated(r) ? null : 'CONSULTANT'],
    [r.dateReturned, done ? null : 'CONTRACTOR'],
    [r.dateSentToSubcon, done ? null : 'SUBCONTRACTOR'],
  ];
  return marks.flatMap(([date, holder]) => (date === null ? [] : [{ rev: r.rev, date, holder }]));
}

/**
 * Who had a submittal and for how long, from the dates of its revisions (oldest first). A date earlier than the one
 * before it cannot be placed and is skipped; a stage nothing ends is open until `today`.
 */
export function holderStages(revisions: readonly RevisionDates[], today: IsoDate): HolderStage[] {
  const marks: Mark[] = [];
  for (const mark of revisions.flatMap(marksOf)) {
    const last = marks.at(-1);
    if (last === undefined || mark.date >= last.date) marks.push(mark);
  }
  return marks.flatMap(({ rev, date, holder }, i) => {
    if (holder === null) return [];
    const to = marks[i + 1]?.date ?? null;
    return [{ rev, holder, from: date, to, days: Math.max(0, daysBetween(date, to ?? today)) }];
  });
}
