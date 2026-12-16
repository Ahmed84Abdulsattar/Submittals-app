import { LOG_TYPES, NO_SUBCONTRACTOR, type LogType } from '../codes';
import { subcontractorKey } from '../rules/subcontractor-key';
import { selectRows, type KpiOptions, type ProjectRows } from './compute-kpis';
import { computeSubcontractorPerformance, type SubcontractorPerformance } from './subcontractor-performance';
import { spellingsOf, subcontractorKeyIn } from './subcontractors';
import { isCounted, tallyOf, tilesOf } from './tally';
import type { KpiTiles } from './types';

/** One log of a subcontractor: its own figures, never added to another log's (D40). */
export interface SubcontractorLog {
  readonly logType: LogType;
  /** Projects with at least one of their latest rows in this log. */
  readonly projectCount: number;
  /** All zero when they have nothing in this log. */
  readonly tiles: KpiTiles;
  /** Null when they have nothing in this log. */
  readonly performance: SubcontractorPerformance | null;
}

/** A log's figures with the spellings found in it (only the names of the logs are put together, to show one name). */
export interface SubcontractorLogPart extends SubcontractorLog {
  /** Their key, merged names resolved (ADR-0015 A2). */
  readonly key: string;
  /** The name chosen when names were merged, else null. */
  readonly mergedName: string | null;
  readonly spellings: readonly (readonly [name: string, rows: number])[];
}

export interface SubcontractorLogs {
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  /** Shop Drawings, Materials, As Built: always the three of them, side by side. */
  readonly logs: readonly SubcontractorLog[];
}

/** One subcontractor in one log of the selection. `options.filter.logTypes` is replaced by `logType`. */
export function subcontractorLogPart(
  projects: readonly ProjectRows[],
  nameOrKey: string,
  logType: LogType,
  options: KpiOptions,
): SubcontractorLogPart {
  const key = subcontractorKeyIn(projects, nameOrKey);
  const scoped: KpiOptions = {
    ...options,
    filter: { ...options.filter, logTypes: [logType], subcontractors: [key] },
  };
  const perProject = projects.map((p) => selectRows([p], scoped).filter(isCounted));
  const counted = perProject.flat();
  return {
    key,
    mergedName: counted[0]?.subcontractor.mergedName ?? null,
    logType,
    projectCount: perProject.filter((rows) => rows.length > 0).length,
    tiles: tilesOf(tallyOf(counted)),
    performance: computeSubcontractorPerformance(projects, key, scoped),
    spellings: spellingsOf(counted),
  };
}

/** The three logs of a subcontractor side by side; null for "(none)" and when no log of the selection names them. */
export function combineSubcontractorLogs(
  nameOrKey: string,
  parts: readonly SubcontractorLogPart[],
): SubcontractorLogs | null {
  const key = parts[0]?.key ?? subcontractorKey(nameOrKey);
  if (key === subcontractorKey(NO_SUBCONTRACTOR)) return null;
  const ordered = LOG_TYPES.flatMap((t) => parts.filter((p) => p.logType === t));
  const counts = new Map<string, number>();
  for (const [name, rows] of ordered.flatMap((p) => p.spellings))
    counts.set(name, (counts.get(name) ?? 0) + rows);
  const aliases = [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const [mostFrequent] = aliases;
  if (mostFrequent === undefined) return null;
  const name = ordered.find((p) => p.mergedName !== null)?.mergedName ?? mostFrequent;
  const logs = ordered.map(({ logType, projectCount, tiles, performance }) => ({
    logType,
    projectCount,
    tiles,
    performance,
  }));
  return { key, name, aliases, logs };
}
