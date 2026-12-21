import {
  LOOK_AHEADS,
  hasLocations,
  listKey,
  locationKey,
  matchesFlags,
  rangeDateOf,
  refKeyOf,
  type IsoDate,
  type LogType,
  type LookAhead,
  type RevisionState,
} from '@innovo/domain';
import type { RowView } from './row-model';
import { searchFieldsOf } from './register';
import { orderValue, type SortField } from './sort';

/**
 * Bump when a value below (or a rule it calls) changes how a row is indexed: every log is then stale and built again
 * (ADR-0029 section 2). The golden test of `registerIndexOf` fails until it is bumped.
 */
export const REGISTER_INDEX_REVISION = 1;

/**
 * What the register filters and sorts one row by (ADR-0029 section 1, table `register_rows`): only outputs of the rules
 * the in-memory register uses, so SQL compares and never derives. Dates are ISO days.
 */
export interface RegisterIndexRow {
  readonly id: string;
  readonly projectId: string;
  readonly logType: LogType;
  readonly removed: boolean;
  readonly retired: boolean;
  readonly revisionState: RevisionState;
  /** The status filter compares this (exact). */
  readonly status: string | null;
  /** The `*Sort` values are the `orderValue` of their field: sort keys (R1), compared by code point. */
  readonly statusSort: string | null;
  /** Null only for an empty Ref. */
  readonly submittalRefSort: string | null;
  readonly refKey: string;
  readonly rev: number;
  readonly disciplineSort: string | null;
  readonly categorySort: string | null;
  /** Null unless MS (the Group column of the register). */
  readonly groupSort: string | null;
  readonly subcontractorSort: string | null;
  readonly disciplineKey: string;
  readonly categoryKey: string;
  readonly groupKey: string;
  readonly subcontractorKeys: readonly string[];
  /** Null for a log type without locations (MS): a location filter never matches it. */
  readonly location1Key: string | null;
  readonly location2Key: string | null;
  readonly location3Key: string | null;
  readonly rangeDate: IsoDate | null;
  readonly plannedSubmissionDate: IsoDate | null;
  readonly dateSubmitted: IsoDate | null;
  readonly dateReturned: IsoDate | null;
  readonly dueDate: IsoDate | null;
  readonly daysUnderReview: number | null;
  readonly submissionDelayDays: number | null;
  readonly overdueDays: number;
  /** Overdue Days when the row counts as overdue (with the consultant, above zero); else null. */
  readonly overdueAgeDays: number | null;
  readonly lateVsPlan: boolean;
  readonly rejectedTwice: boolean;
  /** The look-ahead windows the row falls in. */
  readonly lookAhead: readonly LookAhead[];
  /** The searched fields, lower-cased, blanks left out. */
  readonly searchValues: readonly string[];
}

/** The order value of a text field (a sort key, or null). */
const textOrder = (view: RowView, field: SortField): string | null => {
  const value = orderValue(view, field);
  return value === null ? null : String(value);
};

function locationKeys(view: RowView): Pick<RegisterIndexRow, 'location1Key' | 'location2Key' | 'location3Key'> {
  const row = view.effective.row;
  if (!hasLocations(row.logType)) return { location1Key: null, location2Key: null, location3Key: null };
  return {
    location1Key: locationKey(row.location1),
    location2Key: locationKey(row.location2),
    location3Key: locationKey(row.location3),
  };
}

function flagsOf(view: RowView): Pick<RegisterIndexRow, 'overdueAgeDays' | 'lateVsPlan' | 'rejectedTwice' | 'lookAhead'> {
  const { ev } = view;
  return {
    overdueAgeDays: matchesFlags(ev, { overdue: true }) ? ev.overdueDays : null,
    lateVsPlan: matchesFlags(ev, { lateVsPlan: true }),
    rejectedTwice: matchesFlags(ev, { rejectedTwice: true }),
    lookAhead: LOOK_AHEADS.filter((window) => matchesFlags(ev, { lookAhead: window })),
  };
}

function classificationOf(view: RowView): Pick<
  RegisterIndexRow,
  | 'disciplineSort' | 'categorySort' | 'groupSort' | 'subcontractorSort'
  | 'disciplineKey' | 'categoryKey' | 'groupKey' | 'subcontractorKeys'
> {
  const c = view.ev.classification;
  return {
    disciplineSort: textOrder(view, 'discipline'),
    categorySort: textOrder(view, 'category'),
    groupSort: textOrder(view, 'group'),
    subcontractorSort: textOrder(view, 'subcontractor'),
    disciplineKey: listKey(c.discipline),
    categoryKey: listKey(c.category),
    groupKey: listKey(c.group),
    subcontractorKeys: [...view.ev.subcontractor.keys],
  };
}

/** The register index row of one evaluated row (ADR-0029 section 1). Pure: same view, same row. */
export function registerIndexOf(view: RowView): RegisterIndexRow {
  const { stored, ev } = view;
  const row = view.effective.row;
  return {
    id: stored.id,
    projectId: stored.projectId,
    logType: row.logType,
    removed: stored.removedAt !== null,
    retired: stored.data.retired,
    revisionState: ev.revisionState,
    status: ev.status,
    statusSort: textOrder(view, 'status'),
    submittalRefSort: textOrder(view, 'submittalRef'),
    refKey: refKeyOf(row.submittalRef),
    rev: row.rev,
    ...classificationOf(view),
    ...locationKeys(view),
    rangeDate: rangeDateOf(row),
    plannedSubmissionDate: row.plannedSubmissionDate,
    dateSubmitted: row.dateSubmitted,
    dateReturned: row.dateReturned,
    dueDate: ev.dueDate,
    daysUnderReview: ev.daysUnderReview,
    submissionDelayDays: ev.submissionDelay,
    overdueDays: ev.overdueDays,
    ...flagsOf(view),
    searchValues: searchFieldsOf(view).flatMap((value) => (value === null ? [] : [value.toLowerCase()])),
  };
}
