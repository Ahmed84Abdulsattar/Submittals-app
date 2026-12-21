import { NO_SUBCONTRACTOR, type LogType } from '../codes';
import { monthOf, type IsoDate } from '../dates';
import { ratio } from '../ratio';
import { resolveSubcontractorKey } from '../rules/subcontractor-alias';
import { subcontractorKey } from '../rules/subcontractor-key';
import { mergeSubcontractorBuckets, sumTallies, type ProjectDigest, type SubcontractorFigures } from './digest';
import { aliasesOf, progressOfMonths, subcontractorRowsOf } from './digest-summary';
import type { SubcontractorLogPart } from './subcontractor-logs';
import {
  MIN_RANKED_SUBMITTALS,
  type SubcontractorPerformance,
  type SubcontractorRanking,
  type WholeLogFigures,
} from './subcontractor-performance';
import type { SubcontractorDirectoryEntry, SubcontractorProfile, SubcontractorProjectKpis } from './subcontractors';
import { countWithRate, emptyTally, rejectionOf, tilesOf, type Tally } from './tally';

const NONE_KEY = subcontractorKey(NO_SUBCONTRACTOR);

/** The key of a name or key: every project carries the same merged names, so the first project's are read. */
const keyIn = (projects: readonly ProjectDigest[], nameOrKey: string): string =>
  resolveSubcontractorKey(nameOrKey, projects[0]?.settings.subcontractorAliases);

/** `subcontractorDirectory` of the projects these digests were built from (same options), in the same order. */
export function subcontractorDirectoryOfDigests(projects: readonly ProjectDigest[]): SubcontractorDirectoryEntry[] {
  const merged = mergeSubcontractorBuckets(projects.map((p) => p.digest.subcontractor));
  const found = new Map(merged.map((b) => [b.key, b] as const));
  return subcontractorRowsOf(merged).map((s) => ({
    ...s,
    aliases: aliasesOf(found.get(s.key)),
    projectCount: projects.filter((p) => p.digest.subcontractor.some((b) => b.key === s.key)).length,
  }));
}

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

/** `computeSubcontractorPerformance` for the resolved `key`; null when none of their latest rows is in the selection. */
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

/** A project with the figures of the subcontractor in it: every identity that `key` names (as the subcontractor filter). */
interface Mine {
  readonly projectId: string;
  /** With and without latest rows. */
  readonly all: readonly SubcontractorFigures[];
  /** With latest rows, in first-seen order. */
  readonly counted: readonly SubcontractorFigures[];
  readonly rows: number;
}

function mineOf(projects: readonly ProjectDigest[], key: string): Mine[] {
  const wanted = subcontractorKey(key);
  return projects.map((p) => {
    const all = p.digest.subcontractorFigures.filter((f) => f.keys.includes(wanted));
    const counted = all.filter((f) => f.tally.total > 0);
    return { projectId: p.projectId, all, counted, rows: counted.reduce((n, f) => n + f.tally.total, 0) };
  });
}

const tilesOfFigures = (figures: readonly SubcontractorFigures[]) => tilesOf(sumTallies(figures.map((f) => f.tally)));

function projectKpis(mine: Mine): SubcontractorProjectKpis[] {
  const kpis = subcontractorRowsOf(mergeSubcontractorBuckets([mine.counted]))[0];
  return kpis === undefined ? [] : [{ projectId: mine.projectId, kpis, tiles: tilesOfFigures(mine.counted) }];
}

/**
 * `computeSubcontractorProfile` of the projects these digests were built from (same options; their own subcontractor
 * filter never counts here), in the same order.
 */
export function subcontractorProfileOfDigests(
  projects: readonly ProjectDigest[],
  nameOrKey: string,
  today: IsoDate,
): SubcontractorProfile | null {
  const key = keyIn(projects, nameOrKey);
  if (key === NONE_KEY) return null;
  const mine = mineOf(projects, key)
    .filter((m) => m.rows > 0)
    .sort((a, b) => b.rows - a.rows);
  const merged = mergeSubcontractorBuckets(mine.map((m) => m.counted));
  const totals = subcontractorRowsOf(merged)[0];
  const performance = subcontractorPerformanceOfDigests(projects, key);
  if (totals === undefined || performance === null) return null;
  const monthsOf = (m: Mine) => m.all.map((f) => f.months);
  return {
    key,
    name: totals.name,
    aliases: aliasesOf(merged.find((b) => b.key === key)),
    tiles: tilesOfFigures(mine.flatMap((m) => m.counted)),
    totals,
    performance,
    projects: mine.flatMap(projectKpis),
    monthlyProgress: progressOfMonths(mine.flatMap(monthsOf), monthOf(today)),
    progressByProject: mine.map((m) => ({
      projectId: m.projectId,
      monthlyProgress: progressOfMonths(monthsOf(m), monthOf(today)),
    })),
  };
}

/**
 * `subcontractorLogPart` from the digests of ONE log type (built with `filter.logTypes = [logType]` and the same other
 * options), in project order.
 */
export function subcontractorLogPartOfDigests(
  projects: readonly ProjectDigest[],
  nameOrKey: string,
  logType: LogType,
): SubcontractorLogPart {
  const key = keyIn(projects, nameOrKey);
  const mine = mineOf(projects, key);
  const counted = mine.flatMap((m) => m.counted);
  return {
    key,
    mergedName: counted[0]?.mergedName ?? null,
    logType,
    projectCount: mine.filter((m) => m.rows > 0).length,
    tiles: tilesOfFigures(counted),
    performance: subcontractorPerformanceOfDigests(projects, key),
    spellings: mergeSubcontractorBuckets(mine.map((m) => m.counted)).flatMap((b) => b.spellings),
  };
}
