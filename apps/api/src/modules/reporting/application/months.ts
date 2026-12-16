import { LOG_TYPES, type LogType, type MonthStatus } from '@innovo/contracts';
import {
  listedMonths,
  monthOf,
  monthStatusOf,
  type ClosedVersions,
  type IsoDate,
  type IsoMonth,
} from '@innovo/domain';
import type { ProjectInput } from './kpi-summary';
import type { StoredVersion } from './ports';

/** Log types the project has data for (SD, MS, AB): live rows or an active source file. Each is closed separately. */
export function logTypesOf(input: ProjectInput): LogType[] {
  return LOG_TYPES.filter(
    (lt) =>
      input.data.rows.some((r) => r.logType === lt && !r.retired) ||
      input.files.some((f) => f.logType === lt),
  );
}

/** Latest stored version per log type of one month (a log type without one is not closed). */
export function closedVersionsOf(versions: readonly StoredVersion[], month: IsoMonth): ClosedVersions {
  const latest: Partial<Record<LogType, number>> = {};
  for (const v of versions) {
    if (v.month !== month) continue;
    if (v.version > (latest[v.logType] ?? 0)) latest[v.logType] = v.version;
  }
  return latest;
}

/**
 * Months the Progress screen lists for ONE log type (D40): closed ones, ended ones not yet closed, and the current month
 * (LIVE). Only that log's rows and snapshots decide which months appear.
 */
export function monthStatuses(
  input: ProjectInput,
  versions: readonly StoredVersion[],
  today: IsoDate,
  logType: LogType,
): MonthStatus[] {
  const own = versions.filter((v) => v.logType === logType);
  const dates = input.data.rows
    .filter((r) => !r.retired && r.logType === logType)
    .map((r) => r.dateSubmitted ?? r.plannedSubmissionDate)
    .filter((d): d is string => d !== null);
  const seen = [...dates.map(monthOf), ...own.map((v) => v.month)];
  return listedMonths(seen, today).map((month) =>
    monthStatusOf(month, today, [logType], closedVersionsOf(own, month)),
  );
}

/** Ended months not closed yet, each with the log types that wait. Nothing for a project without live rows. */
export function waitingMonths(input: ProjectInput, versions: readonly StoredVersion[], today: IsoDate): Map<IsoMonth, LogType[]> {
  const byMonth = new Map<IsoMonth, LogType[]>();
  if (!input.data.rows.some((r) => !r.retired)) return byMonth;
  for (const logType of logTypesOf(input))
    for (const m of monthStatuses(input, versions, today, logType))
      if (m.state === 'NOT_CLOSED') byMonth.set(m.month, [...(byMonth.get(m.month) ?? []), logType]);
  return byMonth;
}

/**
 * The logs the month-end report of `month` is about, with the newest closed version of each: closed ones, and open ones
 * with data up to that month. A log that starts later (or has a file but no dated rows) does not keep the month open.
 */
export function reportLogsOf(
  input: ProjectInput,
  versions: readonly StoredVersion[],
  today: IsoDate,
  month: IsoMonth,
): { readonly logType: LogType; readonly closedVersion: number | null }[] {
  const closed = closedVersionsOf(versions, month);
  return logTypesOf(input)
    .filter((lt) => closed[lt] !== undefined || monthStatuses(input, versions, today, lt).some((m) => m.month === month))
    .map((logType) => ({ logType, closedVersion: closed[logType] ?? null }));
}
