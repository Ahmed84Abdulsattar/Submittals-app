import { REVISION_STATES, type RevisionState } from '../codes';
import type { IsoMonth } from '../dates';
import type { KpiFilter } from '../evaluate/types';
import type { ProjectSettings } from '../project';
import { emptyTally, type Tally } from './tally';

/**
 * KPI digest (ADR-0030): what the KPI rules have counted for the rows of ONE project in one selection (in the stored
 * case: one log type, no filter), before anything is divided or put in display order. Integers and strings only, so it
 * survives JSON; every list is in first-seen row order, because labels and ties depend on it. `digestOf` builds one;
 * the `...OfDigests` functions give the same results from the digests of several projects, in project order, as the row
 * functions of the same name give from their rows.
 *
 * Bump when the content of a digest changes (a new part, another rule): stored digests of an older revision are stale.
 */
export const KPI_DIGEST_REVISION = 1;

/** Rows of one key of a dimension, with the label of the first row seen. */
export interface DigestBucket {
  readonly key: string;
  readonly label: string;
  readonly tally: Tally;
}

/** A spelling of a subcontractor's name (trimmed, blank = "(none)") and the rows written that way. */
export type SpellingCount = readonly [spelling: string, rows: number];

/** The latest rows of one subcontractor (`SubcontractorIdentity.key`) in the selection. */
export interface SubcontractorBucket extends DigestBucket {
  /** The name chosen when names were merged, else null. */
  readonly mergedName: string | null;
  /** First-seen order. */
  readonly spellings: readonly SpellingCount[];
}

/** Rows per calendar month: `[submitted, approved]`. Every revision, every month (the 12-month window is cut when read). */
export type MonthCounts = Readonly<Record<IsoMonth, readonly [submitted: number, approved: number]>>;

/**
 * One subcontractor with the subcontractor filter left out (what their page compares them with): their latest rows, the
 * earlier revisions of those submittals and their monthly counts. A subcontractor with no latest row has an empty tally.
 */
export interface SubcontractorFigures extends SubcontractorBucket {
  /** Every key that names them (`SubcontractorIdentity.keys`). */
  readonly keys: readonly string[];
  /** Submittals whose Rev 0 got an approval or a rejection, and those approved. */
  readonly reviewedRev0: number;
  readonly approvedRev0: number;
  /** Submittals sent at least once, and the sum of their rounds (highest submitted Rev. + 1). */
  readonly submitted: number;
  readonly rounds: number;
  readonly months: MonthCounts;
}

/** Answered revisions with both dates: how many, the sum of their days under review, how many within the review days. */
export interface ReviewCount {
  readonly answered: number;
  readonly days: number;
  readonly inTime: number;
}

export interface DisciplineReviewCount extends ReviewCount {
  readonly key: string;
  /** The label of the LAST row seen (as `computeReviewTimes` keeps it). */
  readonly label: string;
}

export interface ReviewDigest {
  readonly rev0: ReviewCount;
  readonly resubmission: ReviewCount;
  /** First-seen order. */
  readonly byDiscipline: readonly DisciplineReviewCount[];
  /** Answered, but a date is missing or the two do not fit. */
  readonly undated: number;
}

export interface KpiDigest {
  /** Every row of the selection (not retired) by L / S / X. */
  readonly states: Readonly<Record<RevisionState, number>>;
  /** The counted (latest) rows. */
  readonly tally: Tally;
  readonly discipline: readonly DigestBucket[];
  readonly group: readonly DigestBucket[];
  readonly category: readonly DigestBucket[];
  /** Shop Drawing template rows only. */
  readonly location2: readonly DigestBucket[];
  readonly subcontractor: readonly SubcontractorBucket[];
  /** Every revision of the selection, the date range ignored. */
  readonly months: MonthCounts;
  readonly reviews: ReviewDigest;
  /** The subcontractor filter left out; those with latest rows first, in first-seen order. */
  readonly subcontractorFigures: readonly SubcontractorFigures[];
}

/** A project's digest with what the results need of the project. Lists of these are in project order. */
export interface ProjectDigest {
  readonly projectId: string;
  readonly settings: ProjectSettings;
  readonly digest: KpiDigest;
}

const isSet = (list: readonly string[] | undefined): boolean => list !== undefined && list.length > 0;

/**
 * True when the filter selects a whole log: no dimension and no date bound (the log types are not a filter here, a
 * digest is of one log). Only then may a stored digest answer.
 */
export function isUnfiltered(filter: KpiFilter | undefined): boolean {
  if (filter === undefined) return true;
  const { disciplines, groups, categories, subcontractors, location1, location2, location3, dateRange } = filter;
  const dated = dateRange !== undefined && (dateRange.from !== null || dateRange.to !== null);
  return ![disciplines, groups, categories, subcontractors, location1, location2, location3].some(isSet) && !dated;
}

export const emptyStates = (): Record<RevisionState, number> =>
  Object.fromEntries(REVISION_STATES.map((s) => [s, 0])) as Record<RevisionState, number>;

type StateCounts = Readonly<Record<RevisionState, number>>;

/** Rows by L / S / X of several selections, added up. */
export function sumStates(lists: readonly StateCounts[]): Record<RevisionState, number> {
  const states = emptyStates();
  for (const counts of lists) for (const s of REVISION_STATES) states[s] += counts[s];
  return states;
}

/** Adds the counts of `t` to `sum`. */
export function addTally(sum: Tally, t: Tally): void {
  sum.total += t.total;
  for (const c of Object.keys(sum.categories) as (keyof Tally['categories'])[]) sum.categories[c] += t.categories[c];
  for (const [status, n] of Object.entries(t.statuses) as [keyof Tally['statuses'], number][])
    sum.statuses[status] = (sum.statuses[status] ?? 0) + n;
  sum.overdue += t.overdue;
  sum.overdueAges = sum.overdueAges.map((n, i) => n + (t.overdueAges[i] ?? 0));
  sum.withConsultant += t.withConsultant;
  sum.lateVsPlan += t.lateVsPlan;
  sum.clearCopyReminders += t.clearCopyReminders;
}

export function sumTallies(tallies: readonly Tally[]): Tally {
  const sum = emptyTally();
  for (const t of tallies) addTally(sum, t);
  return sum;
}

/** Buckets of several projects as one list: a key keeps the place and the label of its first bucket; counts add. */
export function mergeBuckets(lists: readonly (readonly DigestBucket[])[]): DigestBucket[] {
  const merged = new Map<string, { label: string; tally: Tally }>();
  for (const bucket of lists.flat()) {
    const entry = merged.get(bucket.key) ?? { label: bucket.label, tally: emptyTally() };
    addTally(entry.tally, bucket.tally);
    merged.set(bucket.key, entry);
  }
  return [...merged].map(([key, entry]) => ({ key, ...entry }));
}

/** The same for subcontractors: spellings add in first-seen order; the merged name is the last one seen. */
export function mergeSubcontractorBuckets(lists: readonly (readonly SubcontractorBucket[])[]): SubcontractorBucket[] {
  const names = new Map<string, { mergedName: string | null; spellings: Map<string, number> }>();
  for (const bucket of lists.flat()) {
    const entry = names.get(bucket.key) ?? { mergedName: null, spellings: new Map<string, number>() };
    entry.mergedName = bucket.mergedName;
    for (const [spelling, rows] of bucket.spellings) entry.spellings.set(spelling, (entry.spellings.get(spelling) ?? 0) + rows);
    names.set(bucket.key, entry);
  }
  return mergeBuckets(lists).map((bucket) => {
    const entry = names.get(bucket.key);
    return { ...bucket, mergedName: entry?.mergedName ?? null, spellings: [...(entry?.spellings ?? [])] };
  });
}

export function addMonthCounts(sum: Record<IsoMonth, [number, number]>, months: MonthCounts): void {
  for (const [month, [submitted, approved]] of Object.entries(months)) {
    const at = sum[month] ?? [0, 0];
    sum[month] = [at[0] + submitted, at[1] + approved];
  }
}
