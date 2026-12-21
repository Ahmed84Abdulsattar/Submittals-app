import {
  listKey,
  overdueAgeOf,
  subcontractorKey,
  type LogType,
  type LookAhead,
  type RevisionState,
} from '@innovo/domain';
import { revisionStatesAsked, searchNeedleOf, type RegisterCriteria } from './register';
import type { SortField, SortSpec } from './sort';

/**
 * `registerPredicate` + `sortViews` as plain parameters for the register index (ADR-0029 section 4): every key is made
 * here with the SAME function the predicate applies to the row, so the database only compares. An empty list is no
 * filter (as `inList`); a null value or a false flag is no filter either.
 */
export interface RegisterQuery {
  readonly logTypes: readonly LogType[];
  readonly includeRemoved: boolean;
  readonly includeRetired: boolean;
  /** Never empty: the latest (L) when none is asked for. */
  readonly revisionStates: readonly RevisionState[];
  readonly statuses: readonly string[];
  readonly disciplineKeys: readonly string[];
  readonly groupKeys: readonly string[];
  readonly categoryKeys: readonly string[];
  /** Matches when the row's subcontractor keys share one of these. */
  readonly subcontractorKeys: readonly string[];
  readonly location1Keys: readonly string[];
  readonly location2Keys: readonly string[];
  readonly location3Keys: readonly string[];
  /** Inclusive bounds on the range date (D5). */
  readonly from: string | null;
  readonly to: string | null;
  /** Null: no overdue question; else the overdue age from `overdueFrom` to `overdueTo` (null = and more). */
  readonly overdueFrom: number | null;
  readonly overdueTo: number | null;
  readonly lateVsPlan: boolean;
  readonly rejectedTwice: boolean;
  readonly lookAhead: LookAhead | null;
  /** Trimmed and lower-cased; null = no text filter. */
  readonly q: string | null;
  readonly sort: SortSpec;
}

/** The default order of the register: Ref. then Rev. (the tie-breaks follow it). */
export const DEFAULT_SORT: SortSpec = { field: 'submittalRef', direction: 'asc' };

const keys = (values: readonly string[] | undefined, keyOf: (value: string) => string): string[] =>
  [...new Set((values ?? []).map(keyOf))];

function dimensionsOf(c: RegisterCriteria): Pick<
  RegisterQuery,
  'disciplineKeys' | 'groupKeys' | 'categoryKeys' | 'subcontractorKeys' | 'location1Keys' | 'location2Keys' | 'location3Keys'
> {
  return {
    disciplineKeys: keys(c.disciplines, listKey),
    groupKeys: keys(c.groups, listKey),
    categoryKeys: keys(c.categories, listKey),
    subcontractorKeys: keys(c.subcontractors, subcontractorKey),
    location1Keys: keys(c.location1, listKey),
    location2Keys: keys(c.location2, listKey),
    location3Keys: keys(c.location3, listKey),
  };
}

/** The register filters and sort as index parameters. Same rows, same order as `registerPredicate` + `sortViews`. */
export function registerQueryOf(criteria: RegisterCriteria, sort: SortSpec | undefined): RegisterQuery {
  const age = overdueAgeOf(criteria);
  const needle = searchNeedleOf(criteria.q);
  return {
    logTypes: [...new Set(criteria.logTypes ?? [])],
    includeRemoved: criteria.includeRemoved === true,
    includeRetired: criteria.includeRetired === true,
    revisionStates: [...revisionStatesAsked(criteria)],
    statuses: [...new Set(criteria.statuses ?? [])],
    ...dimensionsOf(criteria),
    from: criteria.from ?? null,
    to: criteria.to ?? null,
    overdueFrom: age === null ? null : age.from,
    overdueTo: age === null ? null : age.to,
    lateVsPlan: criteria.lateVsPlan === true,
    rejectedTwice: criteria.rejectedTwice === true,
    lookAhead: criteria.lookAhead ?? null,
    q: needle === '' ? null : needle,
    sort: sort ?? DEFAULT_SORT,
  };
}

/** The sort fields, for a fixed map to columns (never the request text in SQL). */
export const REGISTER_SORT_FIELDS: readonly SortField[] = [
  'submittalRef', 'rev', 'logType', 'discipline', 'category', 'group', 'subcontractor', 'status',
  'plannedSubmissionDate', 'dateSubmitted', 'dateReturned', 'dueDate', 'daysUnderReview', 'overdueDays', 'submissionDelayDays',
];
