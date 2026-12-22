import { LOG_TYPES, NO_SUBCONTRACTOR, type LogType } from '../codes';
import { subcontractorKey } from '../rules/subcontractor-key';
import { digestsOfProjects } from './digest-build';
import { subcontractorLogPartOfDigests } from './digest-subcontractors';
import type { KpiOptions, ProjectRows } from './select';
import type { SubcontractorLogPart, SubcontractorLogs } from './subcontractor-types';

/** One subcontractor in one log of the selection. `options.filter.logTypes` is replaced by `logType`. */
export function subcontractorLogPart(
  projects: readonly ProjectRows[],
  nameOrKey: string,
  logType: LogType,
  options: KpiOptions,
): SubcontractorLogPart {
  const scoped: KpiOptions = { ...options, filter: { ...options.filter, logTypes: [logType] } };
  return subcontractorLogPartOfDigests(digestsOfProjects(projects, scoped), nameOrKey, logType);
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
