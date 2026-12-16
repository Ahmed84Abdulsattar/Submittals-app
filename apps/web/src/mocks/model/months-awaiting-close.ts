import type { IsoDate } from '@innovo/domain';
import type { LogType, MonthAwaitingClose } from '@innovo/contracts';
import type { ProjectSnapshots } from './portfolio-snapshot';
import { logTypesOf, monthStatuses } from './snapshots';

const newestFirst = (a: MonthAwaitingClose, b: MonthAwaitingClose): number =>
  b.month.localeCompare(a.month) || a.project.code.localeCompare(b.project.code);

function ofProject({ data, snapshots }: ProjectSnapshots, today: IsoDate, drafts: ReadonlyMap<string, string>): MonthAwaitingClose[] {
  if (!data.rows.some((r) => r.removedAt === null && !r.data.retired)) return [];
  const byMonth = new Map<string, LogType[]>();
  for (const logType of logTypesOf(data)) {
    for (const m of monthStatuses(data, snapshots, today, logType)) {
      if (m.state === 'NOT_CLOSED') byMonth.set(m.month, [...(byMonth.get(m.month) ?? []), logType]);
    }
  }
  const { id, code, name } = data.project;
  return [...byMonth].map(([month, logTypes]) => ({
    project: { id, code, name },
    month,
    logTypes,
    autoFreezeOn: drafts.get(`${id}:${month}`) ?? null,
  }));
}

/**
 * GET /months/awaiting-close (D62, as the API): every ended month a log type with data has not closed yet, over the
 * given (ACTIVE) projects, newest month first, then by project code.
 */
export function monthsAwaitingClose(
  projects: readonly ProjectSnapshots[],
  today: IsoDate,
  /** Automatic freeze dates of the drafts, by `projectId:month`. */
  drafts: ReadonlyMap<string, string> = new Map(),
): MonthAwaitingClose[] {
  return projects.flatMap((p) => ofProject(p, today, drafts)).sort(newestFirst);
}
