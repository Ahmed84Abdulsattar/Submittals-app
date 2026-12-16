import { NO_SUBCONTRACTOR } from '../codes';
import type { EvaluatedRow } from '../evaluate/types';
import { ratio } from '../ratio';
import { refKeyOf } from '../rules/revision';
import { subcontractorKey } from '../rules/subcontractor-key';
import { selectRows, type KpiOptions, type ProjectRows } from './compute-kpis';
import { addRow, countWithRate, emptyTally, isCounted, rejectionOf, type Tally } from './tally';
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

interface Figures {
  tally: Tally;
  reviewedRev0: number;
  approvedRev0: number;
  submitted: number;
  rounds: number;
}

const emptyFigures = (): Figures => ({
  tally: emptyTally(),
  reviewedRev0: 0,
  approvedRev0: 0,
  submitted: 0,
  rounds: 0,
});

const NONE_KEY = subcontractorKey(NO_SUBCONTRACTOR);

const keyOf = (e: EvaluatedRow): string => e.subcontractor.key;

/** One submittal of one subcontractor on a project. */
const submittalOf = (e: EvaluatedRow): string =>
  `${e.row.logType}|${keyOf(e)}|${refKeyOf(e.row.submittalRef)}`;

const isSubmitted = (e: EvaluatedRow): boolean =>
  e.row.dateSubmitted !== null || e.row.consultantCode !== null;

function figuresFor(byKey: Map<string, Figures>, key: string): Figures {
  const found = byKey.get(key);
  if (found !== undefined) return found;
  const created = emptyFigures();
  byKey.set(key, created);
  return created;
}

function addRev0(figures: Figures, e: EvaluatedRow): void {
  if (e.row.rev !== 0 || (e.kpiCategory !== 'APPROVED' && e.kpiCategory !== 'REJECTED')) return;
  figures.reviewedRev0 += 1;
  if (e.kpiCategory === 'APPROVED') figures.approvedRev0 += 1;
}

/**
 * Adds one project: the latest rows of the selection give the KPIs; the earlier revisions of these same submittals
 * (whatever their dates) give the Rev 0 answer and the number of rounds. Terminated revisions (X) never count.
 */
function addProject(
  byKey: Map<string, Figures>,
  latest: readonly EvaluatedRow[],
  revisions: readonly EvaluatedRow[],
): void {
  const selected = new Set(latest.map(submittalOf));
  for (const e of latest) addRow(figuresFor(byKey, keyOf(e)).tally, e);
  const highest = new Map<string, { readonly key: string; readonly rev: number }>();
  for (const e of revisions) {
    const id = submittalOf(e);
    if (e.revisionState === 'X' || !selected.has(id)) continue;
    addRev0(figuresFor(byKey, keyOf(e)), e);
    if (isSubmitted(e) && e.row.rev >= (highest.get(id)?.rev ?? 0))
      highest.set(id, { key: keyOf(e), rev: e.row.rev });
  }
  for (const { key, rev } of highest.values()) {
    const figures = figuresFor(byKey, key);
    figures.submitted += 1;
    figures.rounds += rev + 1;
  }
}

function wholeLogOf(all: readonly Figures[]): WholeLogFigures {
  const sum = (read: (f: Figures) => number): number => all.reduce((n, f) => n + read(f), 0);
  const total = sum((f) => f.tally.total);
  const submitted = sum((f) => f.submitted);
  return {
    approvalRate: ratio(sum((f) => f.tally.categories.APPROVED), total),
    firstTimeApprovalRate: ratio(sum((f) => f.approvedRev0), sum((f) => f.reviewedRev0)),
    rejectionRate: ratio(sum((f) => f.tally.categories.REJECTED), total),
    averageReviewRounds: submitted === 0 ? null : sum((f) => f.rounds) / submitted,
  };
}

const approvalRateOf = (f: Figures): number => ratio(f.tally.categories.APPROVED, f.tally.total) ?? 0;

function rankingOf(byKey: ReadonlyMap<string, Figures>, key: string): SubcontractorRanking {
  const ranked = [...byKey].filter(([k, f]) => k !== NONE_KEY && f.tally.total >= MIN_RANKED_SUBMITTALS);
  const mine = byKey.get(key);
  const isRanked = mine !== undefined && ranked.some(([k]) => k === key);
  return {
    rank: isRanked
      ? 1 + ranked.filter(([, f]) => approvalRateOf(f) > approvalRateOf(mine)).length
      : null,
    ranked: ranked.length,
    sample: mine?.tally.total ?? 0,
    minimum: MIN_RANKED_SUBMITTALS,
  };
}

/**
 * Performance of the subcontractor `key` (merged names resolved) in one log (`options.filter.logTypes`), compared with everyone else in the same
 * selection. Null when none of their latest rows is in it.
 */
export function computeSubcontractorPerformance(
  projects: readonly ProjectRows[],
  key: string,
  options: KpiOptions,
): SubcontractorPerformance | null {
  const everyone: KpiOptions = { ...options, filter: { ...options.filter, subcontractors: undefined } };
  const byKey = new Map<string, Figures>();
  const targets: number[] = [];
  for (const project of projects) {
    const latest = selectRows([project], everyone).filter(isCounted);
    addProject(byKey, latest, selectRows([project], everyone, false));
    if (latest.some((e) => keyOf(e) === key)) targets.push(project.settings.rejectionTarget);
  }
  const mine = byKey.get(key);
  if (mine === undefined || mine.tally.total === 0) return null;
  return {
    firstTimeApproval: { ...countWithRate(mine.approvedRev0, mine.reviewedRev0), reviewed: mine.reviewedRev0 },
    rejection: rejectionOf(mine.tally, targets),
    reviewRounds: {
      submitted: mine.submitted,
      average: mine.submitted === 0 ? null : mine.rounds / mine.submitted,
    },
    ranking: rankingOf(byKey, key),
    wholeLog: wholeLogOf([...byKey.values()]),
  };
}
