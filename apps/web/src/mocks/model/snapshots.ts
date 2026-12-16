import {
  KpiSummarySchema,
  LOG_TYPES,
  type LogType,
  type MonthEndSnapshot,
  type MonthStatus,
  type SnapshotTrigger,
  type SnapshotVersion,
} from '@innovo/contracts';
import {
  buildMonthEndSnapshot,
  endOfMonth,
  monthOf,
  listedMonths,
  monthStatusOf,
  planMonthClose,
  type ClosedVersions,
  type IsoDate,
  type IsoMonth,
  type MonthEndSnapshot as DomainSnapshot,
} from '@innovo/domain';
import { userRef } from '../auth';
import type { HandlerContext } from '../context';
import { rowData, toDomainCorrection, type StoredSnapshot, type StoredUser } from '../stored';
import { filesById, isLive, presentSubmittal, viewRows } from './rows';
import { settingsOf, type ProjectData } from './project-data';

/** Log types the project has data for (live rows or an active file). */
export function logTypesOf(data: ProjectData): LogType[] {
  return LOG_TYPES.filter(
    (lt) =>
      data.rows.some((r) => r.data.logType === lt && r.removedAt === null && !r.data.retired) ||
      data.files.some((f) => f.logType === lt && f.status === 'ACTIVE'),
  );
}

const versionOf = (s: StoredSnapshot): SnapshotVersion => {
  const { snapshot } = s;
  return {
    projectId: snapshot.projectId,
    logType: snapshot.logType,
    month: snapshot.month,
    version: snapshot.version,
    trigger: snapshot.trigger,
    reason: snapshot.reason,
    closedAt: snapshot.closedAt,
    closedBy: snapshot.closedBy,
  };
};

export const versionsOf = (all: readonly StoredSnapshot[]): SnapshotVersion[] => all.map(versionOf);

/** Newest version of (logType, month), or the given one. */
export function findSnapshot(
  all: readonly StoredSnapshot[],
  logType: LogType,
  month: string,
  version?: number,
): StoredSnapshot | null {
  const mine = all.filter((s) => s.snapshot.logType === logType && s.snapshot.month === month);
  if (version !== undefined) return mine.find((s) => s.snapshot.version === version) ?? null;
  return mine.sort((a, b) => b.snapshot.version - a.snapshot.version)[0] ?? null;
}

function contractSnapshot(
  domain: DomainSnapshot,
  meta: Omit<SnapshotVersion, 'logType' | 'month'>,
  data: ProjectData,
): MonthEndSnapshot {
  const stamps = data.files.filter((f) => f.status === 'ACTIVE' && f.logType === domain.logType);
  return {
    ...meta,
    logType: domain.logType,
    month: domain.month,
    reportDate: domain.reportDate,
    rejectionTarget: domain.rejectionTarget,
    reviewDaysRev0: domain.reviewDaysRev0,
    reviewDaysResubmission: domain.reviewDaysResubmission,
    kpis: KpiSummarySchema.parse({
      ...domain.kpis,
      scope: { projectIds: [meta.projectId], filters: { logType: domain.logType } },
      subcontractors: domain.subcontractors,
      monthlyProgress: domain.monthlyProgress,
      byProject: [],
      fileLastSavedAt: stamps.map((f) => f.lastModified).sort()[0] ?? null,
    }),
    subcontractors: domain.subcontractors.map((s) => ({ ...s })),
    monthlyProgress: {
      reportMonth: domain.monthlyProgress.reportMonth,
      months: domain.monthlyProgress.months.map((m) => ({ ...m })),
    },
    sourceFiles: stamps.map((f) => ({ id: f.id, eTag: f.eTag, lastSavedAt: f.lastModified })),
  };
}

export interface CloseRequest {
  readonly ctx: HandlerContext;
  /** Null: frozen by the system (AUTO). */
  readonly user: StoredUser | null;
  readonly data: ProjectData;
  readonly existing: readonly StoredSnapshot[];
  readonly month: IsoMonth;
  readonly trigger: SnapshotTrigger;
  readonly reason: string | null;
  /** Re-close only these log types; default all that have data. */
  readonly logTypes?: readonly LogType[] | undefined;
}

/** What the domain's month-end figures are computed from. */
export function snapshotInput(data: ProjectData) {
  return {
    rows: data.rows
      .filter((r) => r.removedAt === null && !r.data.retired)
      .map((r) => ({ ...r.data, rowKey: r.rowKey })),
    corrections: data.corrections.map(toDomainCorrection),
    settings: settingsOf(data.project),
  };
}

function freezeOne(req: CloseRequest, logType: LogType, version: number): StoredSnapshot {
  const { ctx, data, month } = req;
  const settings = settingsOf(data.project);
  const domain = buildMonthEndSnapshot({
    ...snapshotInput(data),
    logType,
    month,
    today: ctx.today(),
    sourceFiles: data.files
      .filter((f) => f.status === 'ACTIVE')
      .map((f) => ({ id: f.id, eTag: f.eTag, lastSavedAt: f.lastModified })),
  });
  const meta = {
    projectId: data.project.id,
    version,
    trigger: req.trigger,
    reason: req.reason,
    closedAt: ctx.nowIso(),
    closedBy: req.user === null ? null : userRef(req.user),
  };
  const files = filesById(data.files);
  const reportDate: IsoDate = endOfMonth(month);
  const rows = viewRows(data, reportDate)
    .filter((v) => isLive(v) && v.effective.row.logType === logType && v.ev.revisionState === 'L')
    .map((v) => presentSubmittal(v, settings, files));
  return {
    snapshot: contractSnapshot(domain, meta, data),
    rows,
    frozen: domain.rows.map((r) => rowData(r.row)),
  };
}

/** The latest stored version per log type of one month. */
export function closedVersionsOf(all: readonly StoredSnapshot[], month: IsoMonth): ClosedVersions {
  const versions: Partial<Record<LogType, number>> = {};
  for (const logType of LOG_TYPES) {
    const latest = findSnapshot(all, logType, month);
    if (latest !== null) versions[logType] = latest.snapshot.version;
  }
  return versions;
}

/**
 * Closes (or re-closes) a month for a project: one frozen version per log type, computed once by @innovo/domain.
 * The rules (only an ended month, only an active project, re-close needs a reason, versions) are `planMonthClose`.
 */
export function closeMonth(req: CloseRequest): StoredSnapshot[] {
  const planned = planMonthClose({
    projectStatus: req.data.project.status,
    month: req.month,
    today: req.ctx.today(),
    trigger: req.trigger,
    reason: req.reason,
    available: logTypesOf(req.data),
    closed: closedVersionsOf(req.existing, req.month),
    ...(req.logTypes === undefined ? {} : { logTypes: req.logTypes }),
  });
  return planned.map(({ logType, version }) => freezeOne(req, logType, version));
}

/** Months the Progress screen lists: closed ones, ended ones not yet closed, and the current month (LIVE). */
export function monthStatuses(
  data: ProjectData,
  snapshots: readonly StoredSnapshot[],
  today: IsoDate,
  logType?: LogType,
): MonthStatus[] {
  const dates = data.rows
    .map((r) => r.data.dateSubmitted ?? r.data.plannedSubmissionDate)
    .filter((d): d is string => d !== null);
  const seen = [...dates.map(monthOf), ...snapshots.map((s) => s.snapshot.month)];
  const wanted = logType === undefined ? logTypesOf(data) : [logType];
  return listedMonths(seen, today).map((month) =>
    monthStatusOf(month, today, wanted, closedVersionsOf(snapshots, month)),
  );
}
