import { KpiSummarySchema, type LogType, type SnapshotTrigger, type Submittal } from '@innovo/contracts';
import { buildMonthEndSnapshot, type IsoDate, type IsoMonth, type MonthEndSnapshot as DomainSnapshot } from '@innovo/domain';
import type { ProjectInput } from './kpi-summary';
import type { SnapshotWrite, SourceFileStamp } from './ports';

export interface FreezeRequest {
  readonly input: ProjectInput;
  readonly logType: LogType;
  readonly month: IsoMonth;
  readonly today: IsoDate;
  readonly version: number;
  readonly trigger: SnapshotTrigger;
  readonly reason: string | null;
  readonly closedById: string | null;
  /** ISO timestamp of the close. */
  readonly closedAt: string;
  /** The live latest rows of this log type as of the last day of the month (contract shape). */
  readonly rows: readonly Submittal[];
}

/** The KPI summary stored with a snapshot: the domain figures of one log type of one project. */
function kpisOf(domain: DomainSnapshot, projectId: string, stamps: readonly SourceFileStamp[]) {
  const { logType } = domain;
  return KpiSummarySchema.parse({
    ...domain.kpis,
    scope: { projectIds: [projectId], filters: { logType } },
    subcontractors: domain.subcontractors,
    monthlyProgress: domain.monthlyProgress,
    byProject: [],
    fileLastSavedAt: stamps.map((f) => f.lastSavedAt).filter((t): t is string => t !== null).sort()[0] ?? null,
  });
}

/**
 * Freezes one project + log type for a month (ADR-0010 A1-A3): the figures are computed once by @innovo/domain on
 * effective values (Technical Manager corrections applied, Excel values kept per field) and stored; they are never
 * recomputed from today's settings.
 */
export function freezeSnapshot(req: FreezeRequest): SnapshotWrite {
  const { input, logType, month } = req;
  const { project, data } = req.input;
  const stamps = input.files.filter((f) => f.logType === logType);
  const sourceFiles = stamps.map((f) => ({ id: f.id, eTag: f.eTag, lastSavedAt: f.lastSavedAt }));
  const domain = buildMonthEndSnapshot({
    rows: data.rows,
    corrections: data.corrections,
    settings: project.settings,
    logType,
    month,
    today: req.today,
    sourceFiles,
  });
  return {
    snapshot: {
      projectId: project.id,
      logType,
      month,
      version: req.version,
      trigger: req.trigger,
      reason: req.reason,
      closedAt: req.closedAt,
      closedById: req.closedById,
      reportDate: domain.reportDate,
      rejectionTarget: domain.rejectionTarget,
      reviewDaysRev0: domain.reviewDaysRev0,
      reviewDaysResubmission: domain.reviewDaysResubmission,
      kpis: kpisOf(domain, project.id, stamps),
      subcontractors: domain.subcontractors.map((s) => ({ ...s })),
      monthlyProgress: {
        reportMonth: domain.monthlyProgress.reportMonth,
        months: domain.monthlyProgress.months.map((m) => ({ ...m })),
      },
      sourceFiles,
    },
    rows: req.rows,
  };
}
