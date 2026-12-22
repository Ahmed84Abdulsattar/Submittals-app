import type { EvaluatedRow } from '../evaluate/types';
import type { ProjectSettings } from '../project';
import { listKey } from '../rules/classification';
import type { DisciplineReviewCount, ProjectDigest, ReviewCount, ReviewDigest } from './digest';
import { mergeDisplaySettings } from './display-settings';
import { selectRows, type KpiOptions, type ProjectRows } from './select';
import { countWithRate } from './tally';
import type { CountWithRate } from './types';

/** How long the consultant took to answer (docs/05 section 19): calendar days from Date Submitted to Date Returned. */
export interface ReviewTime {
  /** Revisions answered with both dates: what the average is made of. */
  readonly answered: number;
  /** Null without an answer. */
  readonly averageDays: number | null;
  /** Answered within the review days of their own project and revision; rate over `answered`. */
  readonly inTime: CountWithRate;
}

export interface RevisionReviewTime extends ReviewTime {
  /** The review days the projects allow; null when they differ. */
  readonly allowedDays: number | null;
}

export interface DisciplineReviewTime extends ReviewTime {
  readonly key: string;
  readonly label: string;
}

export interface ReviewTimes {
  readonly all: ReviewTime;
  readonly rev0: RevisionReviewTime;
  readonly resubmission: RevisionReviewTime;
  /** Only disciplines with an answer, in the order of the project's list. */
  readonly byDiscipline: readonly DisciplineReviewTime[];
  /** Answered, but a date is missing or the two do not fit: in none of the figures. */
  readonly undated: number;
}

type Counter = { -readonly [K in keyof ReviewCount]: number };

const noReviews = (): Counter => ({ answered: 0, days: 0, inTime: 0 });

function addReview(count: Counter, days: number, inTime: boolean): void {
  count.answered += 1;
  count.days += days;
  if (inTime) count.inTime += 1;
}

/**
 * The review counts of an evaluated population: every answered revision, not only the latest (each one was a review);
 * a terminated one (TR) was not. Disciplines in first-seen order, labelled by the last row seen.
 */
export function reviewDigestOf(population: readonly EvaluatedRow[]): ReviewDigest {
  const [rev0, resubmission] = [noReviews(), noReviews()];
  const disciplines = new Map<string, Counter & { label: string }>();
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

const sumOf = (counts: readonly ReviewCount[]): ReviewCount => ({
  answered: counts.reduce((n, c) => n + c.answered, 0),
  days: counts.reduce((n, c) => n + c.days, 0),
  inTime: counts.reduce((n, c) => n + c.inTime, 0),
});

const timeOf = ({ answered, days, inTime }: ReviewCount): ReviewTime => ({
  answered,
  averageDays: answered === 0 ? null : days / answered,
  inTime: countWithRate(inTime, answered),
});

const sharedBy = (values: readonly number[]): number | null => (new Set(values).size === 1 ? (values[0] ?? null) : null);

/** Disciplines in first-seen order with the label seen last, then in the order of the projects' list. */
function disciplinesOf(reviews: readonly ReviewDigest[], settings: readonly ProjectSettings[]): DisciplineReviewTime[] {
  const merged = new Map<string, { label: string; counts: ReviewCount[] }>();
  for (const d of reviews.flatMap((r) => r.byDiscipline)) {
    const entry = merged.get(d.key) ?? { label: d.label, counts: [] };
    entry.label = d.label;
    entry.counts.push(d);
    merged.set(d.key, entry);
  }
  const order = mergeDisplaySettings(settings).disciplines.map((d) => listKey(d.code));
  const place = (key: string): number => (order.includes(key) ? order.indexOf(key) : order.length);
  return [...merged]
    .sort(([a, x], [b, y]) => place(a) - place(b) || x.label.localeCompare(y.label))
    .map(([key, { label, counts }]) => ({ key, label, ...timeOf(sumOf(counts)) }));
}

/** Review times from the review counts of the projects (in project order), each with its own settings. */
function reviewTimesOf(reviews: readonly ReviewDigest[], settings: readonly ProjectSettings[]): ReviewTimes {
  const rev0 = sumOf(reviews.map((r) => r.rev0));
  const resubmission = sumOf(reviews.map((r) => r.resubmission));
  return {
    all: timeOf(sumOf([rev0, resubmission])),
    rev0: { ...timeOf(rev0), allowedDays: sharedBy(settings.map((s) => s.reviewDaysRev0)) },
    resubmission: { ...timeOf(resubmission), allowedDays: sharedBy(settings.map((s) => s.reviewDaysResubmission)) },
    byDiscipline: disciplinesOf(reviews, settings),
    undated: reviews.reduce((n, r) => n + r.undated, 0),
  };
}

/** Review times of the selection (docs/05 section 19). */
export function computeReviewTimes(projects: readonly ProjectRows[], options: KpiOptions): ReviewTimes {
  return reviewTimesOf([reviewDigestOf(selectRows(projects, options))], projects.map((p) => p.settings));
}

/** `computeReviewTimes` of the projects these digests were built from (same options), in the same order. */
export function reviewTimesOfDigests(projects: readonly ProjectDigest[]): ReviewTimes {
  return reviewTimesOf(projects.map((p) => p.digest.reviews), projects.map((p) => p.settings));
}
