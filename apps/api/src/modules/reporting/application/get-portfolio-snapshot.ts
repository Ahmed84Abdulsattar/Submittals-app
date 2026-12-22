import {
  KpiSummarySchema,
  type KpiSummary,
  type LogType,
  type PortfolioSnapshot,
} from '@innovo/contracts';
import {
  MonthNotClosedError,
  combineSnapshots,
  type IsoMonth,
  type MonthEndSnapshot as DomainSnapshot,
} from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { withCurrentDisciplineLabels } from '../domain/snapshot-disciplines';
import { PROJECT_DIRECTORY, SNAPSHOT_STORE, type ProjectDirectory, type SnapshotStore, type StoredSnapshot } from './ports';
import { inProjectScope } from './project-scope';

export interface PortfolioSnapshotInput {
  readonly month: IsoMonth;
  /** One log type (D40): the portfolio snapshot never sums across logs. */
  readonly logType: LogType;
  /** Active projects the caller may see. */
  readonly visibleProjectIds: readonly string[];
}

/** combineSnapshots reads only the summary figures; the frozen register rows are not needed. */
const forCombining = (s: StoredSnapshot): DomainSnapshot => ({ ...s, rows: [] });

/**
 * GET /portfolio/snapshots/{month}?logType=: the sum of the stored project snapshots of ONE log type (ADR-0010, D40). Counts are summed
 * and rates recomputed by @innovo/domain (`combineSnapshots`), never averaged; nothing is recomputed from today's data.
 * No project closed this log type for the month: MonthNotClosedError (404), like a project snapshot.
 */
@Injectable()
export class GetPortfolioSnapshot {
  constructor(
    @Inject(PROJECT_DIRECTORY) private readonly projects: ProjectDirectory,
    @Inject(SNAPSHOT_STORE) private readonly store: SnapshotStore,
  ) {}

  async execute(input: PortfolioSnapshotInput): Promise<PortfolioSnapshot> {
    const active = (await this.projects.listActive()).filter(inProjectScope(input.visibleProjectIds));
    // One read for every project (not one per project): the newest version each closed.
    const stored = await this.store.newestOfMonth(active.map((p) => p.id), input.logType, input.month);
    const byId = new Map(stored.map((s) => [s.projectId, s]));
    const included: string[] = [];
    const missing: string[] = [];
    const frozen: DomainSnapshot[] = [];
    const byProject: KpiSummary['byProject'] = [];
    for (const project of active) {
      const found = byId.get(project.id) ?? null;
      (found === null ? missing : included).push(project.id);
      if (found === null) continue;
      frozen.push(forCombining(found));
      const { id, code, name } = project;
      byProject.push({ projectId: id, code, name, tiles: found.kpis.tiles });
    }
    if (frozen.length === 0) throw new MonthNotClosedError(input.month, input.logType);
    const combined = combineSnapshots(frozen);
    // Display only (ADR-0017 A7): frozen discipline codes labelled as today's; the disciplines are the template set's.
    const disciplines = active[0]?.settings.disciplines ?? [];
    const kpis = KpiSummarySchema.parse({
      ...withCurrentDisciplineLabels(combined.kpis, disciplines),
      scope: { projectIds: included, filters: { logType: input.logType } },
      subcontractors: combined.subcontractors,
      monthlyProgress: combined.monthlyProgress,
      byProject,
      fileLastSavedAt: null,
    });
    return { month: input.month, logType: input.logType, projectIds: included, missingProjectIds: missing, kpis };
  }
}
