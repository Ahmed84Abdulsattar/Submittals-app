import type { DataChecks, DataChecksQuery, PortfolioUpdates, PortfolioUpdatesQuery, ProjectUpdates, UpdatesQuery } from '@innovo/contracts';
import { checkRows, countUpdates, latestFile, lookAlikeSubcontractors, pageGroups, periodStart, updatesSince, type IsoDate, type LogType } from '@innovo/domain';
import type { StoredSubmittalChange } from '../stored';
import { settingsOf, type ProjectData } from './project-data';
import { filesById, isLive, viewRows } from './rows';

interface Moment {
  readonly nowIso: string;
  readonly today: IsoDate;
}

function loggedRows(data: ProjectData, logType: LogType, today: IsoDate) {
  const files = filesById(data.files);
  return viewRows(data, today)
    .filter((v) => v.stored.data.logType === logType && !v.stored.data.retired)
    .map(({ stored, ev }) => ({ id: stored.id, createdAt: stored.createdAt, removedAt: stored.removedAt, fileName: files.get(stored.fileId)?.fileName ?? 'unknown', ev }));
}

/** GET /projects/{id}/updates: the same rules as the API, on the demo store. */
export function updatesOf(data: ProjectData, recorded: readonly StoredSubmittalChange[], query: UpdatesQuery, { nowIso, today }: Moment): ProjectUpdates {
  const { logType, period } = query;
  const rows = loggedRows(data, logType, today);
  const own = new Set(rows.map((r) => r.id));
  const changes = recorded.filter((c) => own.has(c.submittalId));
  const newest = [...changes].sort((a, b) => b.changedAt.localeCompare(a.changedAt))[0];
  const lastFile = latestFile(rows, newest === undefined ? null : { name: newest.fileName, readAt: newest.changedAt });
  const since = periodStart(period, lastFile, nowIso);
  const groups = since === null ? [] : updatesSince({ rows, changes, since, settings: settingsOf(data.project) });
  return { logType, period, lastFile, groups: pageGroups(groups, query) };
}

/** One project in GET /portfolio/updates; null when it does not have the log. */
export function updateCountsOf(
  data: ProjectData,
  changes: readonly StoredSubmittalChange[],
  { logType, period }: PortfolioUpdatesQuery,
  { nowIso, today }: Moment,
): PortfolioUpdates['projects'][number] | null {
  const rows = loggedRows(data, logType, today);
  if (rows.length === 0) return null;
  const since = periodStart(period, null, nowIso) ?? nowIso;
  const { id: projectId, code, name } = data.project;
  return { projectId, code, name, ...countUpdates(updatesSince({ rows, changes, since, settings: settingsOf(data.project) })) };
}

/** GET /projects/{id}/data-checks. */
export function dataChecksFor(data: ProjectData, query: DataChecksQuery, today: IsoDate): DataChecks {
  const { logType } = query;
  const files = filesById(data.files);
  const live = viewRows(data, today).filter(isLive);
  const { rows, groups } = checkRows(
    live
      .filter((v) => v.stored.data.logType === logType)
      .map(({ stored, ev }) => ({ id: stored.id, excel: stored.data, ev, warnings: stored.warnings, fileName: files.get(stored.fileId)?.fileName ?? 'unknown', sheet: stored.sheet })),
  );
  const names = live.map((v) => v.stored.data.subcontractor);
  return {
    logType,
    rows,
    groups: pageGroups(groups, query),
    lookAlikes: lookAlikeSubcontractors(names, data.project.subcontractorAliases),
  };
}
