import { LOCATION_NOT_SET, NO_SUBCONTRACTOR } from '../codes';
import { monthOf, type IsoMonth } from '../dates';
import { locationKey, matchesFilter } from '../evaluate/filter';
import type { EvaluatedRow, KpiFilter } from '../evaluate/types';
import { hasLocations } from '../project';
import { listKey } from '../rules/classification';
import { refKeyOf } from '../rules/revision';
import { selectRows, type KpiOptions, type ProjectRows } from './compute-kpis';
import {
  emptyStates,
  type DigestBucket,
  type DisciplineReviewCount,
  type KpiDigest,
  type ReviewCount,
  type ReviewDigest,
  type SubcontractorBucket,
  type SubcontractorFigures,
} from './digest';
import { addRow, emptyTally, isCounted, tallyOf, type Tally } from './tally';

type Read = (e: EvaluatedRow) => string;

/** One bucket per key in first-seen order, labelled by its first row (as `breakdown` and the status tables do). */
function bucketsOf(rows: readonly EvaluatedRow[], keyOf: Read, labelOf: Read): DigestBucket[] {
  const buckets = new Map<string, { label: string; tally: Tally }>();
  for (const e of rows) {
    const key = keyOf(e);
    const bucket = buckets.get(key) ?? { label: labelOf(e), tally: emptyTally() };
    addRow(bucket.tally, e);
    buckets.set(key, bucket);
  }
  return [...buckets].map(([key, bucket]) => ({ key, ...bucket }));
}

const spellingOf: Read = (e) => e.row.subcontractor?.trim() || NO_SUBCONTRACTOR;
const subcontractorLabel: Read = (e) => e.subcontractor.mergedName ?? spellingOf(e);

interface Names {
  mergedName: string | null;
  spellings: Map<string, number>;
}

function namesOf(rows: readonly EvaluatedRow[]): Map<string, Names> {
  const names = new Map<string, Names>();
  for (const e of rows) {
    const entry = names.get(e.subcontractor.key) ?? { mergedName: null, spellings: new Map<string, number>() };
    entry.mergedName = e.subcontractor.mergedName;
    entry.spellings.set(spellingOf(e), (entry.spellings.get(spellingOf(e)) ?? 0) + 1);
    names.set(e.subcontractor.key, entry);
  }
  return names;
}

function subcontractorBuckets(counted: readonly EvaluatedRow[]): SubcontractorBucket[] {
  const names = namesOf(counted);
  return bucketsOf(counted, (e) => e.subcontractor.key, subcontractorLabel).map((bucket) => {
    const entry = names.get(bucket.key);
    return { ...bucket, mergedName: entry?.mergedName ?? null, spellings: [...(entry?.spellings ?? [])] };
  });
}

type Months = Record<IsoMonth, [number, number]>;

/** Monthly progress counts (docs/05 section 5): submitted by Date Submitted, approved (A, B) by Date Returned. */
function addToMonths(months: Months, e: EvaluatedRow): void {
  const bump = (month: IsoMonth, index: 0 | 1): void => {
    const at = months[month] ?? [0, 0];
    at[index] += 1;
    months[month] = at;
  };
  if (e.row.dateSubmitted !== null) bump(monthOf(e.row.dateSubmitted), 0);
  if (e.kpiCategory === 'APPROVED' && e.row.dateReturned !== null) bump(monthOf(e.row.dateReturned), 1);
}

function monthsOf(rows: readonly EvaluatedRow[]): Months {
  const months: Months = {};
  for (const e of rows) addToMonths(months, e);
  return months;
}

const noReviews = (): { answered: number; days: number; inTime: number } => ({ answered: 0, days: 0, inTime: 0 });

function addReview(count: { answered: number; days: number; inTime: number }, days: number, inTime: boolean): void {
  count.answered += 1;
  count.days += days;
  if (inTime) count.inTime += 1;
}

/** Review times (docs/05 section 19): every answered revision, a terminated one (TR) is no review. */
function reviewsOf(population: readonly EvaluatedRow[]): ReviewDigest {
  const [rev0, resubmission] = [noReviews(), noReviews()];
  const disciplines = new Map<string, ReviewCount & { label: string }>();
  let undated = 0;
  for (const e of population) {
    if (e.row.consultantCode === null || e.row.consultantCode === 'TR') continue;
    if (e.row.dateReturned === null || e.daysUnderReview === null) {
      undated += 1;
      continue;
    }
    const inTime = e.daysUnderReview <= e.reviewPeriod;
    addReview(e.row.rev !== 0 ? resubmission : rev0, e.daysUnderReview, inTime);
    const key = listKey(e.classification.discipline);
    const entry = { ...(disciplines.get(key) ?? noReviews()), label: e.classification.discipline };
    addReview(entry, e.daysUnderReview, inTime);
    disciplines.set(key, entry);
  }
  const byDiscipline: DisciplineReviewCount[] = [...disciplines].map(([key, entry]) => ({ key, ...entry }));
  return { rev0, resubmission, byDiscipline, undated };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Figures = Mutable<Omit<SubcontractorFigures, 'spellings' | 'months'>> & { months: Months };

/** One submittal of one subcontractor on a project (as `computeSubcontractorPerformance` tells them apart). */
const submittalOf: Read = (e) => `${e.row.logType}|${e.subcontractor.key}|${refKeyOf(e.row.submittalRef)}`;
const isSubmitted = (e: EvaluatedRow): boolean => e.row.dateSubmitted !== null || e.row.consultantCode !== null;

function figuresFor(byKey: Map<string, Figures>, e: EvaluatedRow): Figures {
  const { key, keys, mergedName } = e.subcontractor;
  const found = byKey.get(key);
  if (found !== undefined) return found;
  const created: Figures = {
    key, keys: [...keys], mergedName, label: subcontractorLabel(e), tally: emptyTally(),
    reviewedRev0: 0, approvedRev0: 0, submitted: 0, rounds: 0, months: {},
  };
  byKey.set(key, created);
  return created;
}

/** The Rev 0 answer and the rounds of the selected submittals, from every revision; terminated ones (X) never count. */
function addRevisions(byKey: Map<string, Figures>, selected: ReadonlySet<string>, revisions: readonly EvaluatedRow[]): void {
  const highest = new Map<string, { readonly key: string; readonly rev: number }>();
  for (const e of revisions) {
    const figures = figuresFor(byKey, e);
    addToMonths(figures.months, e);
    const id = submittalOf(e);
    if (e.revisionState === 'X' || !selected.has(id)) continue;
    if (e.row.rev === 0 && (e.kpiCategory === 'APPROVED' || e.kpiCategory === 'REJECTED')) {
      figures.reviewedRev0 += 1;
      if (e.kpiCategory === 'APPROVED') figures.approvedRev0 += 1;
    }
    if (isSubmitted(e) && e.row.rev >= (highest.get(id)?.rev ?? 0)) highest.set(id, { key: e.subcontractor.key, rev: e.row.rev });
  }
  for (const { key, rev } of highest.values()) {
    const figures = byKey.get(key);
    if (figures === undefined) continue;
    figures.submitted += 1;
    figures.rounds += rev + 1;
  }
}

/** `latest`: the counted rows with their dates in range; `revisions`: every row, whatever its dates. */
function subcontractorFigures(latest: readonly EvaluatedRow[], revisions: readonly EvaluatedRow[]): SubcontractorFigures[] {
  const byKey = new Map<string, Figures>();
  for (const e of latest) addRow(figuresFor(byKey, e).tally, e);
  addRevisions(byKey, new Set(latest.map(submittalOf)), revisions);
  const names = namesOf(latest);
  return [...byKey.values()].map((figures) => ({ ...figures, spellings: [...(names.get(figures.key)?.spellings ?? [])] }));
}

function countStates(population: readonly EvaluatedRow[]): KpiDigest['states'] {
  const states = emptyStates();
  for (const e of population) states[e.revisionState] += 1;
  return states;
}

/**
 * The digest of one project's rows that are already evaluated, for a selection (ADR-0030). It selects as the row
 * functions do: the date range applies to the tally, the breakdowns, the review times and the latest rows of the
 * subcontractor figures; it is ignored for the monthly counts and for the earlier revisions the subcontractor figures read.
 *
 * `evaluated` must be `evaluateRows` over exactly the project's rows of the digest (the same rows, settings and report
 * date `digestOf` would use): revision states depend on which rows were evaluated together. Retired rows are left out here.
 */
export function digestOfEvaluated(evaluated: readonly EvaluatedRow[], filter: KpiFilter | undefined): KpiDigest {
  const live = evaluated.filter((e) => !e.row.retired);
  const select = (f: KpiFilter, withDates = true): EvaluatedRow[] => live.filter((e) => matchesFilter(e, f, withDates));
  const chosen: KpiFilter = filter ?? {};
  const everyone: KpiFilter = { ...chosen, subcontractors: undefined };
  const population = select(chosen);
  const counted = population.filter(isCounted);
  const classified = (read: (e: EvaluatedRow) => string): DigestBucket[] => bucketsOf(counted, (e) => listKey(read(e)), read);
  return {
    states: countStates(population),
    tally: tallyOf(counted),
    discipline: classified((e) => e.classification.discipline),
    group: classified((e) => e.classification.group),
    category: classified((e) => e.classification.category),
    location2: bucketsOf(
      counted.filter((e) => hasLocations(e.row.logType)),
      (e) => locationKey(e.row.location2),
      (e) => e.row.location2?.trim() || LOCATION_NOT_SET,
    ),
    subcontractor: subcontractorBuckets(counted),
    months: monthsOf(select(chosen, false)),
    reviews: reviewsOf(population),
    subcontractorFigures: subcontractorFigures(select(everyone).filter(isCounted), select(everyone, false)),
  };
}

/** The digest of one project for a selection (ADR-0030): its rows evaluated (remembered per rows, D52), then digested. */
export function digestOf(project: ProjectRows, options: KpiOptions): KpiDigest {
  return digestOfEvaluated(selectRows([project], { today: options.today }), options.filter);
}
