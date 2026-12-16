import type { EvaluatedRow } from '../evaluate/types';
import { listKey } from '../rules/classification';
import { mergeDisplaySettings } from './display-settings';
import { selectRows, type KpiOptions, type ProjectRows } from './compute-kpis';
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

interface Review {
  readonly days: number;
  readonly inTime: boolean;
  readonly resubmission: boolean;
  readonly discipline: string;
}

function reviewOf(e: EvaluatedRow): Review | null {
  if (e.row.dateReturned === null || e.daysUnderReview === null) return null;
  return {
    days: e.daysUnderReview,
    inTime: e.daysUnderReview <= e.reviewPeriod,
    resubmission: e.row.rev !== 0,
    discipline: e.classification.discipline,
  };
}

function timeOf(reviews: readonly Review[]): ReviewTime {
  const answered = reviews.length;
  return {
    answered,
    averageDays: answered === 0 ? null : reviews.reduce((sum, r) => sum + r.days, 0) / answered,
    inTime: countWithRate(reviews.filter((r) => r.inTime).length, answered),
  };
}

const sharedBy = (values: readonly number[]): number | null => (new Set(values).size === 1 ? (values[0] ?? null) : null);

function disciplinesOf(reviews: readonly Review[], projects: readonly ProjectRows[]): DisciplineReviewTime[] {
  const order = mergeDisplaySettings(projects.map((p) => p.settings)).disciplines.map((d) => listKey(d.code));
  const place = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  const labels = new Map(reviews.map((r) => [listKey(r.discipline), r.discipline]));
  return [...labels]
    .sort(([a, la], [b, lb]) => place(a) - place(b) || la.localeCompare(lb))
    .map(([key, label]) => ({ key, label, ...timeOf(reviews.filter((r) => listKey(r.discipline) === key)) }));
}

/** Every answered revision of the selection, not only the latest: each one was a review. A terminated one (TR) was not. */
export function computeReviewTimes(projects: readonly ProjectRows[], options: KpiOptions): ReviewTimes {
  const answered = selectRows(projects, options).filter(({ row }) => row.consultantCode !== null && row.consultantCode !== 'TR');
  const reviews = answered.flatMap((e) => reviewOf(e) ?? []);
  return {
    all: timeOf(reviews),
    rev0: { ...timeOf(reviews.filter((r) => !r.resubmission)), allowedDays: sharedBy(projects.map((p) => p.settings.reviewDaysRev0)) },
    resubmission: { ...timeOf(reviews.filter((r) => r.resubmission)), allowedDays: sharedBy(projects.map((p) => p.settings.reviewDaysResubmission)) },
    byDiscipline: disciplinesOf(reviews, projects),
    undated: answered.length - reviews.length,
  };
}
