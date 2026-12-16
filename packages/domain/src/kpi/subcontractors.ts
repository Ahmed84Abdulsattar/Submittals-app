import { NO_SUBCONTRACTOR } from '../codes';
import type { EvaluatedRow } from '../evaluate/types';
import { ratio } from '../ratio';
import { resolveSubcontractorKey } from '../rules/subcontractor-alias';
import { subcontractorKey } from '../rules/subcontractor-key';
import { bySubcontractor } from './breakdowns';
import { selectRows, type KpiOptions, type ProjectRows } from './compute-kpis';
import { computeMonthlyProgress } from './progress';
import { computeSubcontractorPerformance, type SubcontractorPerformance } from './subcontractor-performance';
import { isCounted, tallyOf, tilesOf } from './tally';
import type { KpiTiles, MonthlyProgress, SubcontractorKpis } from './types';

/** The rows of one project with its id: the subcontractor pages compare projects side by side (D42). */
export interface IdentifiedProjectRows extends ProjectRows {
  readonly projectId: string;
}

/** One subcontractor of the portfolio list (D42): their KPIs over every selected project. */
export interface SubcontractorDirectoryEntry extends SubcontractorKpis {
  /** Every spelling seen, most frequent first; the first one is `name` unless names were merged (ADR-0015 A2). */
  readonly aliases: readonly string[];
  /** Projects with at least one of their latest rows. */
  readonly projectCount: number;
}

export interface SubcontractorProjectKpis {
  readonly projectId: string;
  readonly kpis: SubcontractorKpis;
  /** Summary tiles (% first) of their latest rows on that project. */
  readonly tiles: KpiTiles;
}

/** A subcontractor's page (D42): totals, per-project figures side by side and monthly progress. */
export interface SubcontractorProfile {
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly tiles: KpiTiles;
  readonly totals: SubcontractorKpis;
  /** First-time approval, rejection vs target, review rounds and their place among the others (docs/05 §15). */
  readonly performance: SubcontractorPerformance;
  /** Largest first. */
  readonly projects: readonly SubcontractorProjectKpis[];
  /** Every revision of theirs over all selected projects (docs/05 §5). */
  readonly monthlyProgress: MonthlyProgress;
  /** Same order as `projects`. */
  readonly progressByProject: readonly {
    readonly projectId: string;
    readonly monthlyProgress: MonthlyProgress;
  }[];
}

/** Subcontractors table rows (detailed tab, D2) from an evaluated, filtered population: counts + approval rate. */
export function summariseSubcontractors(population: readonly EvaluatedRow[]): SubcontractorKpis[] {
  const counted = population.filter(isCounted);
  const spellings = spellingsByKey(counted);
  const mergedNames = new Map(counted.map((e) => [e.subcontractor.key, e.subcontractor.mergedName] as const));
  return bySubcontractor(counted).map((bar) => ({
    key: bar.key,
    name: mergedNames.get(bar.key) ?? aliasesOf(spellings.get(bar.key))[0] ?? bar.label,
    total: bar.total,
    approved: bar.approved.count,
    underReview: bar.underReview.count,
    reviseOrRejected: bar.reviseOrRejected.count,
    overdue: bar.overdue.count,
    approvalRate: ratio(bar.approved.count, bar.total),
  }));
}

/**
 * KPIs per subcontractor (docs/05 §10.2): latest rows only, same filters as the dashboard; names grouped by
 * `subcontractorKey` (ADR-0015), blank = "(none)". Largest first.
 */
export function computeSubcontractorKpis(
  projects: readonly ProjectRows[],
  options: KpiOptions,
): SubcontractorKpis[] {
  return summariseSubcontractors(selectRows(projects, options));
}

/** Portfolio list of subcontractors (D42): their KPIs across the selected projects, aliases and project count. */
export function subcontractorDirectory(
  projects: readonly IdentifiedProjectRows[],
  options: KpiOptions,
): SubcontractorDirectoryEntry[] {
  const perProject = projects.map((p) => selectRows([p], options).filter(isCounted));
  const counted = perProject.flat();
  const spellings = spellingsByKey(counted);
  const projectKeys = perProject.map((rows) => new Set(rows.map(keyOfRow)));
  return summariseSubcontractors(counted).map((s) => ({
    ...s,
    aliases: aliasesOf(spellings.get(s.key)),
    projectCount: projectKeys.filter((keys) => keys.has(s.key)).length,
  }));
}

/**
 * One subcontractor's page (D42) for a name or key: null for "(none)" or when none of their latest rows is in the
 * selection. The caller's own subcontractor filter is replaced by this subcontractor.
 */
export function computeSubcontractorProfile(
  projects: readonly IdentifiedProjectRows[],
  nameOrKey: string,
  options: KpiOptions,
): SubcontractorProfile | null {
  const key = subcontractorKeyIn(projects, nameOrKey);
  if (key === subcontractorKey(NO_SUBCONTRACTOR)) return null;
  const scoped: KpiOptions = { ...options, filter: { ...options.filter, subcontractors: [key] } };
  const mine = projects
    .map((p) => ({ project: p, population: selectRows([p], scoped) }))
    .map((x) => ({ ...x, counted: x.population.filter(isCounted) }))
    .filter((x) => x.counted.length > 0)
    .sort((a, b) => b.counted.length - a.counted.length);
  const counted = mine.flatMap((x) => x.counted);
  const totals = summariseSubcontractors(counted)[0];
  const performance = computeSubcontractorPerformance(projects, key, options);
  if (totals === undefined || performance === null) return null;
  return {
    key,
    name: totals.name,
    aliases: aliasesOf(spellingsByKey(counted).get(key)),
    tiles: tilesOf(tallyOf(counted)),
    totals,
    performance,
    projects: mine.flatMap((x) => projectKpis(x.project.projectId, x.counted)),
    monthlyProgress: computeMonthlyProgress(
      mine.map((x) => x.project),
      scoped,
    ),
    progressByProject: mine.map((x) => ({
      projectId: x.project.projectId,
      monthlyProgress: computeMonthlyProgress([x.project], scoped),
    })),
  };
}

function projectKpis(
  projectId: string,
  counted: readonly EvaluatedRow[],
): SubcontractorProjectKpis[] {
  const kpis = summariseSubcontractors(counted)[0];
  return kpis === undefined ? [] : [{ projectId, kpis, tiles: tilesOf(tallyOf(counted)) }];
}

/** The key of a name or key in these projects: every project carries the same merged names. */
export function subcontractorKeyIn(projects: readonly ProjectRows[], nameOrKey: string): string {
  return resolveSubcontractorKey(nameOrKey, projects[0]?.settings.subcontractorAliases);
}

function keyOfRow(e: EvaluatedRow): string {
  return e.subcontractor.key;
}

/** key -> spelling (trimmed) -> count, in first-seen order. */
function spellingsByKey(rows: readonly EvaluatedRow[]): Map<string, Map<string, number>> {
  const byKey = new Map<string, Map<string, number>>();
  for (const e of rows) {
    const spelling = e.row.subcontractor?.trim() || NO_SUBCONTRACTOR;
    const key = keyOfRow(e);
    const counts = byKey.get(key) ?? new Map<string, number>();
    counts.set(spelling, (counts.get(spelling) ?? 0) + 1);
    byKey.set(key, counts);
  }
  return byKey;
}

/** The spellings of one subcontractor's rows with their row counts, in first-seen order. */
export function spellingsOf(rows: readonly EvaluatedRow[]): (readonly [string, number])[] {
  return [...spellingsByKey(rows).values()].flatMap((counts) => [...counts]);
}

/** Spellings, most frequent first; ties keep first-seen order (stable sort). */
function aliasesOf(counts: ReadonlyMap<string, number> | undefined): string[] {
  if (counts === undefined) return [];
  return [...counts].sort((a, b) => b[1] - a[1]).map(([spelling]) => spelling);
}
