import { NO_SUBCONTRACTOR } from '../codes';
import { ratio } from '../ratio';
import { subcontractorKey } from '../rules/subcontractor-key';
import { sumTallies, type ProjectDigest } from './digest';
import { digestsOfProjects } from './digest-build';
import type { KpiOptions, ProjectRows } from './select';
import { countWithRate, emptyTally, rejectionOf, type Tally } from './tally';
import type { CountWithRate, Rate, RejectionVsTarget } from './types';

/**
 * Latest submittals a subcontractor needs in the selection to be ranked: with fewer, one answer moves the approval rate
 * by more than ten points, and a firm with 2 approved submittals would come first (docs/05 §15).
 */
export const MIN_RANKED_SUBMITTALS = 10;

/** Approved at Rev 0; rate ÷ `reviewed`. */
export interface FirstTimeApproval extends CountWithRate {
  /** Submittals whose Rev 0 the consultant answered with an approval or a rejection (E is no verdict). */
  readonly reviewed: number;
}

/** How many times a submittal goes to the consultant: its highest submitted Rev. + 1. */
export interface ReviewRounds {
  /** Submittals sent at least once: the base of the average. */
  readonly submitted: number;
  readonly average: number | null;
}

/** Place by approval rate among the subcontractors with enough submittals; equal rates share a place. */
export interface SubcontractorRanking {
  /** Null when the subcontractor has fewer than `minimum` latest submittals. */
  readonly rank: number | null;
  /** Subcontractors that are ranked. */
  readonly ranked: number;
  /** This subcontractor's latest submittals: what the place is based on. */
  readonly sample: number;
  readonly minimum: number;
}

/** The same figures over every row of the log in the selection, to read the subcontractor's against. */
export interface WholeLogFigures {
  readonly approvalRate: Rate;
  readonly firstTimeApprovalRate: Rate;
  readonly rejectionRate: Rate;
  readonly averageReviewRounds: number | null;
}

/** How a subcontractor performs in ONE log of the selection (docs/05 §15); nothing here spans two logs (D40). */
export interface SubcontractorPerformance {
  readonly firstTimeApproval: FirstTimeApproval;
  /** Against the target of the projects they work on; target null when these differ. */
  readonly rejection: RejectionVsTarget;
  readonly reviewRounds: ReviewRounds;
  readonly ranking: SubcontractorRanking;
  readonly wholeLog: WholeLogFigures;
}

const NONE_KEY = subcontractorKey(NO_SUBCONTRACTOR);

interface Totals {
  tally: Tally;
  reviewedRev0: number;
  approvedRev0: number;
  submitted: number;
  rounds: number;
}

/** Everyone's figures by key, summed over the projects. */
function totalsByKey(projects: readonly ProjectDigest[]): Map<string, Totals> {
  const byKey = new Map<string, Totals>();
  for (const f of projects.flatMap((p) => p.digest.subcontractorFigures)) {
    const sum = byKey.get(f.key) ?? { tally: emptyTally(), reviewedRev0: 0, approvedRev0: 0, submitted: 0, rounds: 0 };
    sum.tally = sumTallies([sum.tally, f.tally]);
    sum.reviewedRev0 += f.reviewedRev0;
    sum.approvedRev0 += f.approvedRev0;
    sum.submitted += f.submitted;
    sum.rounds += f.rounds;
    byKey.set(f.key, sum);
  }
  return byKey;
}

function wholeLogOf(all: readonly Totals[]): WholeLogFigures {
  const sum = (read: (t: Totals) => number): number => all.reduce((n, t) => n + read(t), 0);
  const total = sum((t) => t.tally.total);
  const submitted = sum((t) => t.submitted);
  return {
    approvalRate: ratio(sum((t) => t.tally.categories.APPROVED), total),
    firstTimeApprovalRate: ratio(sum((t) => t.approvedRev0), sum((t) => t.reviewedRev0)),
    rejectionRate: ratio(sum((t) => t.tally.categories.REJECTED), total),
    averageReviewRounds: submitted === 0 ? null : sum((t) => t.rounds) / submitted,
  };
}

const approvalRateOf = (t: Totals): number => ratio(t.tally.categories.APPROVED, t.tally.total) ?? 0;

function rankingOf(byKey: ReadonlyMap<string, Totals>, key: string): SubcontractorRanking {
  const ranked = [...byKey].filter(([k, t]) => k !== NONE_KEY && t.tally.total >= MIN_RANKED_SUBMITTALS);
  const mine = byKey.get(key);
  const isRanked = mine !== undefined && ranked.some(([k]) => k === key);
  return {
    rank: isRanked ? 1 + ranked.filter(([, t]) => approvalRateOf(t) > approvalRateOf(mine)).length : null,
    ranked: ranked.length,
    sample: mine?.tally.total ?? 0,
    minimum: MIN_RANKED_SUBMITTALS,
  };
}

/**
 * Performance of the subcontractor `key` (merged names resolved) in the log these digests were built from, compared with
 * everyone else in the same selection. Null when none of their latest rows is in it.
 */
export function subcontractorPerformanceOfDigests(projects: readonly ProjectDigest[], key: string): SubcontractorPerformance | null {
  const byKey = totalsByKey(projects);
  const mine = byKey.get(key);
  if (mine === undefined || mine.tally.total === 0) return null;
  const targets = projects
    .filter((p) => p.digest.subcontractorFigures.some((f) => f.key === key && f.tally.total > 0))
    .map((p) => p.settings.rejectionTarget);
  return {
    firstTimeApproval: { ...countWithRate(mine.approvedRev0, mine.reviewedRev0), reviewed: mine.reviewedRev0 },
    rejection: rejectionOf(mine.tally, targets),
    reviewRounds: { submitted: mine.submitted, average: mine.submitted === 0 ? null : mine.rounds / mine.submitted },
    ranking: rankingOf(byKey, key),
    wholeLog: wholeLogOf([...byKey.values()]),
  };
}

/** `subcontractorPerformanceOfDigests` of these projects' rows, in one log (`options.filter.logTypes`). */
export function computeSubcontractorPerformance(
  projects: readonly ProjectRows[],
  key: string,
  options: KpiOptions,
): SubcontractorPerformance | null {
  return subcontractorPerformanceOfDigests(digestsOfProjects(projects, options), key);
}
