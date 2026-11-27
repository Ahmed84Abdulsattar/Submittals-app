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

