import {
  KpiSummarySchema,
  type KpiSummary,
  type LogType,
  type PortfolioSnapshot,
} from '@innovo/contracts';
import { combineSnapshots, type MonthEndSnapshot } from '@innovo/domain';
import type { StoredSnapshot } from '../stored';
import type { ProjectData } from './project-data';
import { findSnapshot } from './snapshots';

export interface ProjectSnapshots {
  readonly data: ProjectData;
  readonly snapshots: readonly StoredSnapshot[];
}

/**
 * GET /portfolio/snapshots/{month}: the sum of the stored project snapshots of the month (ADR-0010). The figures come
 * from the frozen KPI summaries of each snapshot, combined by the domain (`combineSnapshots`): counts are summed and
 * rates recomputed, never averaged, and nothing is recomputed from today's settings. One log type only (D40): the logs
 * are never summed together. Null when no project in scope closed that log type for the month.
 */
export function portfolioSnapshot(
  projects: readonly ProjectSnapshots[],
  month: string,
  logType: LogType,
): PortfolioSnapshot | null {
  const included: string[] = [];
  const missing: string[] = [];
  const frozen: MonthEndSnapshot[] = [];
  const byProject: KpiSummary['byProject'] = [];
  for (const { data, snapshots } of projects) {
    const s = findSnapshot(snapshots, logType, month);
    // combineSnapshots reads only the summary figures; the frozen register rows are not needed here.
    const found = s === null ? [] : [{ ...s.snapshot, rows: [] }];
    (found.length === 0 ? missing : included).push(data.project.id);
    frozen.push(...found);
    if (found.length > 0) {
      const { id, code, name } = data.project;
      byProject.push({ projectId: id, code, name, tiles: combineSnapshots(found).kpis.tiles });
    }
  }
  // Nobody closed this log type for the month: nothing to sum (the route answers 404).
  if (frozen.length === 0) return null;
  const combined = combineSnapshots(frozen);
  const kpis = KpiSummarySchema.parse({
    ...combined.kpis,
    scope: { projectIds: included, filters: { logType } },
    subcontractors: combined.subcontractors,
    monthlyProgress: combined.monthlyProgress,
    byProject,
    fileLastSavedAt: null,
  });
  return { month, logType, projectIds: included, missingProjectIds: missing, kpis };
}
