import type {
  LogType,
  Project,
  ProjectSummary,
  ProjectSyncStatus,
  SyncRun,
} from '@innovo/contracts';
import { computeKpis, type IsoDate } from '@innovo/domain';
import { kpiRows } from './kpis';
import { projectImageOf } from './project-image';
import { settingsOf, type ProjectData } from './project-data';
import { logTypesOf } from './snapshots';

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

/** GET /projects/{id}: header facts, review days, the files it reads and its settings. */
export function toProject(data: ProjectData): Project {
  const { project, files } = data;
  const current = (logType: LogType) =>
    files
      .filter((f) => f.logType === logType && f.source === 'UNIFIED' && f.status === 'ACTIVE')
      .at(-1) ?? null;
  const strip = <T extends { contentHash: string }>({ contentHash, ...ref }: T) => {
    void contentHash; // storage-only
    return ref;
  };
  const settings = settingsOf(project);
  const SD = current('SD');
  const MS = current('MS');
  const AB = current('AB');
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
    sourceFiles: {
      SD: SD === null ? null : strip(SD),
      MS: MS === null ? null : strip(MS),
      AB: AB === null ? null : strip(AB),
      legacy: files.filter((f) => f.source === 'LEGACY').map(strip),
    },
    lastSyncedAt: project.lastSyncedAt,
    memberIds: [...project.memberIds],
    settings: {
      rejectionTarget: project.rejectionTarget,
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
