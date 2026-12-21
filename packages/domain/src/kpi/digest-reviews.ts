import { listKey } from '../rules/classification';
import type { ProjectDigest, ReviewCount } from './digest';
import { mergeDisplaySettings } from './display-settings';
import type { DisciplineReviewTime, ReviewTime, ReviewTimes } from './review-times';
import { countWithRate } from './tally';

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
function disciplinesOf(projects: readonly ProjectDigest[]): DisciplineReviewTime[] {
  const merged = new Map<string, { label: string; counts: ReviewCount[] }>();
  for (const d of projects.flatMap((p) => p.digest.reviews.byDiscipline)) {
    const entry = merged.get(d.key) ?? { label: d.label, counts: [] };
    entry.label = d.label;
    entry.counts.push(d);
    merged.set(d.key, entry);
  }
  const order = mergeDisplaySettings(projects.map((p) => p.settings)).disciplines.map((d) => listKey(d.code));
  const place = (key: string): number => (order.includes(key) ? order.indexOf(key) : order.length);
  return [...merged]
    .sort(([a, x], [b, y]) => place(a) - place(b) || x.label.localeCompare(y.label))
    .map(([key, { label, counts }]) => ({ key, label, ...timeOf(sumOf(counts)) }));
}

/** `computeReviewTimes` of the projects these digests were built from (same options), in the same order. */
export function reviewTimesOfDigests(projects: readonly ProjectDigest[]): ReviewTimes {
  const rev0 = sumOf(projects.map((p) => p.digest.reviews.rev0));
  const resubmission = sumOf(projects.map((p) => p.digest.reviews.resubmission));
  return {
    all: timeOf(sumOf([rev0, resubmission])),
    rev0: { ...timeOf(rev0), allowedDays: sharedBy(projects.map((p) => p.settings.reviewDaysRev0)) },
    resubmission: { ...timeOf(resubmission), allowedDays: sharedBy(projects.map((p) => p.settings.reviewDaysResubmission)) },
    byDiscipline: disciplinesOf(projects),
    undated: projects.reduce((n, p) => n + p.digest.reviews.undated, 0),
  };
}
