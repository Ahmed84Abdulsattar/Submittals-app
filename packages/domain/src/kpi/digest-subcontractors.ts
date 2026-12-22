import { NO_SUBCONTRACTOR, type LogType } from '../codes';
import { monthOf, type IsoDate } from '../dates';
import type { ProjectSettings } from '../project';
import { resolveSubcontractorKey } from '../rules/subcontractor-alias';
import { subcontractorKey } from '../rules/subcontractor-key';
import { mergeSubcontractorBuckets, sumTallies, type ProjectDigest, type SubcontractorFigures } from './digest';
import { aliasesOf, subcontractorRowsOf } from './digest-summary';
import { progressOfMonths } from './progress';
import { subcontractorPerformanceOfDigests } from './subcontractor-performance';
import type {
  SubcontractorDirectoryEntry,
  SubcontractorLogPart,
  SubcontractorProfile,
  SubcontractorProjectKpis,
} from './subcontractor-types';
import { tilesOf } from './tally';

const NONE_KEY = subcontractorKey(NO_SUBCONTRACTOR);

/** The key of a name or key: every project carries the same merged names, so the first project's are read. */
export const subcontractorKeyIn = (projects: readonly { readonly settings: ProjectSettings }[], nameOrKey: string): string =>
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
  const key = subcontractorKeyIn(projects, nameOrKey);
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
  const key = subcontractorKeyIn(projects, nameOrKey);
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
