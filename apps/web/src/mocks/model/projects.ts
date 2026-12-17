import type {
  LogType,
  Project,
  ProjectSummary,
  ProjectSyncStatus,
  SyncRun,
} from '@innovo/contracts';
import { DEFAULT_EXCEL_AGE_WARNING_DAYS, computeKpis, excelAgeOf, type IsoDate } from '@innovo/domain';
import { dashboardCheckOf } from './dashboard-check';
import { kpiRows } from './kpis';
import { projectImageOf } from './project-image';
import { settingsOf, type ProjectData } from './project-data';
import { logTypesOf } from './snapshots';
import type { StoredFile } from '../stored';

/** The newest run of each (log type, source): runs are appended, so the last one wins. */
function latestRuns(runs: readonly SyncRun[]): SyncRun[] {
  const latest = new Map<string, SyncRun>();
  for (const run of runs)
    if (run.status !== 'DRY_RUN') latest.set(`${run.logType}:${run.source}`, run);
  return [...latest.values()];
}

export function syncStatusOf(runs: readonly SyncRun[]): ProjectSyncStatus {
  const latest = latestRuns(runs);
  if (latest.length === 0) return 'NEVER_SYNCED';
  const states = latest.map((r) => r.status);
  if (states.includes('NEEDS_CONFIRMATION')) return 'NEEDS_CONFIRMATION';
  if (states.some((s) => s === 'FAILED' || s === 'REJECTED')) return 'FAILED';
  return states.includes('SUCCEEDED_WITH_WARNINGS') ? 'WARNINGS' : 'OK';
}

/** What each log is read from and how it stands: its current file, the file's age and the check against its Dashboard. */
function filesOf(files: readonly StoredFile[], today: IsoDate, warnAfter: number) {
  const current = (logType: LogType) =>
    files
      .filter((f) => f.logType === logType && f.source === 'UNIFIED' && f.status === 'ACTIVE')
      .at(-1) ?? null;
  const strip = ({ contentHash, dashboardFigures, ...ref }: StoredFile) => {
    void contentHash; // storage-only
    void dashboardFigures;
    return ref;
  };
  const age = (file: StoredFile | null) =>
    file === null ? null : excelAgeOf(file.lastModified.slice(0, 10), today, warnAfter);
  const perLog = <T>(of: (file: StoredFile | null) => T) => ({ SD: of(current('SD')), MS: of(current('MS')), AB: of(current('AB')) });
  return {
    sourceFiles: {
      ...perLog((f) => (f === null ? null : strip(f))),
      legacy: files.filter((f) => f.source === 'LEGACY').map(strip),
    },
    excelAge: perLog(age),
    dashboardCheck: perLog(dashboardCheckOf),
  };
}

/** GET /projects/{id}: header facts, review days, the files it reads and its settings. */
export function toProject(data: ProjectData, today: IsoDate): Project {
  const { project, files } = data;
  const settings = settingsOf(project);
  const warnAfter = project.excelAgeWarningDays ?? DEFAULT_EXCEL_AGE_WARNING_DAYS;
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    client: project.client,
    consultant: project.consultant,
    mainContractor: project.mainContractor,
    reviewDaysRev0: project.reviewDaysRev0,
    reviewDaysResubmission: project.reviewDaysResubmission,
    status: project.status,
    ...filesOf(files, today, warnAfter),
    lastSyncedAt: project.lastSyncedAt,
    memberIds: [...project.memberIds],
    settings: {
      rejectionTarget: project.rejectionTarget,
      excelAgeWarningDays: warnAfter,
      statusCodes: settings.statusCodes.map((s) => ({ ...s })),
    },
    image: projectImageOf(project),
  };
}

/** A row of the project list: counts of the latest rows of ONE log (D40) and the approval rate. */
export function toProjectSummary(
  data: ProjectData,
  runs: readonly SyncRun[],
  today: IsoDate,
  logType: LogType,
): ProjectSummary {
  const { project } = data;
  const options = { today, filter: { logTypes: [logType] } };
  const tiles = computeKpis(kpiRows(data, today).rows, settingsOf(project), options).tiles;
  return {
    id: project.id,
    code: project.code,
    name: project.name,
    client: project.client,
    status: project.status,
    lastSyncedAt: project.lastSyncedAt,
    syncStatus: syncStatusOf(runs),
    logType,
    logTypes: logTypesOf(data),
    total: tiles.total,
    approved: tiles.approved.count,
    underReview: tiles.underReview.count,
    reviseOrRejected: tiles.reviseOrRejected.count,
    overdue: tiles.overdue.count,
    approvalRate: tiles.approved.rate,
    image: projectImageOf(project),
  };
}
