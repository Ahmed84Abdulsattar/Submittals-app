import { MAX_UPDATE_ITEMS, type DataChecks, type DataChecksQuery, type ProjectUpdates, type UpdatesQuery } from '@innovo/contracts';
import { checkRows, latestFile, lookAlikeSubcontractors, periodStart, updatesSince, type IsoDate } from '@innovo/domain';
import type { StoredSubmittalChange } from '../stored';
import { settingsOf, type ProjectData } from './project-data';
import { filesById, isLive, viewRows } from './rows';

interface Moment {
  readonly nowIso: string;
  readonly today: IsoDate;
}

const shorten = <Id, Item>({ id, items }: { id: Id; items: readonly Item[] }) => ({ id, count: items.length, items: items.slice(0, MAX_UPDATE_ITEMS) });

/** GET /projects/{id}/updates: the same rules as the API, on the demo store. */
export function updatesOf(data: ProjectData, recorded: readonly StoredSubmittalChange[], { logType, period }: UpdatesQuery, { nowIso, today }: Moment): ProjectUpdates {
  const files = filesById(data.files);
  const rows = viewRows(data, today)
    .filter((v) => v.stored.data.logType === logType && !v.stored.data.retired)
    .map(({ stored, ev }) => ({ id: stored.id, createdAt: stored.createdAt, removedAt: stored.removedAt, fileName: files.get(stored.fileId)?.fileName ?? 'unknown', ev }));
  const own = new Set(rows.map((r) => r.id));
  const changes = recorded.filter((c) => own.has(c.submittalId));
  const newest = [...changes].sort((a, b) => b.changedAt.localeCompare(a.changedAt))[0];
  const lastFile = latestFile(rows, newest === undefined ? null : { name: newest.fileName, readAt: newest.changedAt });
  const since = periodStart(period, lastFile, nowIso);
  const groups = since === null ? [] : updatesSince({ rows, changes, since, settings: settingsOf(data.project) });
  return { logType, period, lastFile, groups: groups.map(shorten) };
}

/** GET /projects/{id}/data-checks. */
export function dataChecksFor(data: ProjectData, { logType }: DataChecksQuery, today: IsoDate): DataChecks {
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
    groups: groups.map(shorten),
    lookAlikes: lookAlikeSubcontractors(names, data.project.subcontractorAliases).slice(0, MAX_UPDATE_ITEMS),
  };
}
