import type { LogType } from '../codes';
import { addMonths, monthOf, type IsoDate, type IsoMonth } from '../dates';
import {
  MonthAlreadyClosedError,
  MonthNotClosedError,
  MonthNotEndedError,
  NothingToCloseError,
  ProjectNotActiveError,
  RecloseReasonRequiredError,
} from '../errors';
import type { ProjectStatus } from '../project';
import { canCloseMonth } from './build-snapshot';
import type { MonthCloseTrigger } from './types';

/**
 * Month-end close rules (ADR-0010 as amended): the current month is LIVE, an ended month is NOT_CLOSED until an admin
 * confirms it (or its draft is frozen automatically, A4), then CLOSED. Closing creates version 1 per log type; a re-close (admin + reason) adds the next version and
 * keeps every earlier one. Only ACTIVE projects close, and only ended months.
 */
export type MonthState = 'LIVE' | 'NOT_CLOSED' | 'CLOSED';

/** Latest stored version per log type of one month; a log type that is missing is not closed. */
export type ClosedVersions = Partial<Record<LogType, number>>;

export interface MonthStatus {
  readonly month: IsoMonth;
  readonly state: MonthState;
  /** Highest version among the log types asked for; null when none is closed. */
  readonly latestVersion: number | null;
}

/** The version a new close or re-close gets: 1 for the first close, then one above the latest. */
export function nextSnapshotVersion(latest: number | null | undefined): number {
  return (latest ?? 0) + 1;
}

/** LIVE for the current (or a later) month; otherwise CLOSED once every log type asked for is closed. */
export function monthStateOf(month: IsoMonth, today: IsoDate, closed: boolean): MonthState {
  if (month >= monthOf(today)) return 'LIVE';
  return closed ? 'CLOSED' : 'NOT_CLOSED';
}

/** Status of one month for the log types asked for (both logs of the project, or one). */
export function monthStatusOf(
  month: IsoMonth,
  today: IsoDate,
  logTypes: readonly LogType[],
  versions: ClosedVersions,
): MonthStatus {
  const known = logTypes.map((lt) => versions[lt]).filter((v): v is number => v !== undefined);
  const closed = logTypes.length > 0 && known.length === logTypes.length;
  return {
    month,
    state: monthStateOf(month, today, closed),
    latestVersion: known.length === 0 ? null : Math.max(...known),
  };
}

/** Months the Progress list shows: from the earliest month with data or a snapshot, up to the current month. */
export function listedMonths(seen: readonly IsoMonth[], today: IsoDate): IsoMonth[] {
  const current = monthOf(today);
  const earliest = [...seen].sort()[0] ?? current;
  const first = earliest < current ? earliest : current;
  const months: IsoMonth[] = [];
  for (let m = first; m <= current; m = addMonths(m, 1)) months.push(m);
  return months;
}

export interface MonthCloseRequest {
  readonly projectStatus: ProjectStatus;
  readonly month: IsoMonth;
  readonly today: IsoDate;
  readonly trigger: MonthCloseTrigger;
  /** Required (non-blank) for RECLOSE and BASELINE. */
  readonly reason: string | null;
  /** Log types the project has data for. */
  readonly available: readonly LogType[];
  /** Log types asked for; default: CLOSE, AUTO and BASELINE = the ones not closed yet, RECLOSE = every available one. */
  readonly logTypes?: readonly LogType[];
  /** What is already stored for the month. */
  readonly closed: ClosedVersions;
}

export interface PlannedClose {
  readonly logType: LogType;
  readonly version: number;
}

function checkRequest(req: MonthCloseRequest): void {
  if (req.projectStatus !== 'ACTIVE') throw new ProjectNotActiveError();
  if (!canCloseMonth(req.month, req.today)) throw new MonthNotEndedError(req.month);
  const needsReason = req.trigger === 'RECLOSE' || req.trigger === 'BASELINE';
  if (needsReason && (req.reason ?? '').trim() === '') {
    throw new RecloseReasonRequiredError();
  }
  if (req.available.length === 0) throw new NothingToCloseError(req.month);
}

/**
 * Which log types a close or re-close freezes, and the version each gets. Pure: the caller builds the snapshots
 * (`buildMonthEndSnapshot`) and stores them append-only.
 * @throws ProjectNotActiveError, MonthNotEndedError, RecloseReasonRequiredError, NothingToCloseError,
 *   MonthAlreadyClosedError (any other trigger on a closed log), MonthNotClosedError (RECLOSE of a log never closed).
 */
export function planMonthClose(req: MonthCloseRequest): PlannedClose[] {
  checkRequest(req);
  const open = req.available.filter((lt) => req.closed[lt] === undefined);
  const targets = req.logTypes ?? (req.trigger === 'RECLOSE' ? req.available : open);
  if (targets.length === 0) throw new MonthAlreadyClosedError(req.month);
  return targets.map((logType) => {
    const latest = req.closed[logType];
    if (req.trigger !== 'RECLOSE' && latest !== undefined)
      throw new MonthAlreadyClosedError(req.month);
    if (req.trigger === 'RECLOSE' && latest === undefined) {
      throw new MonthNotClosedError(req.month, logType);
    }
    return { logType, version: nextSnapshotVersion(latest) };
  });
}

/**
 * The old months of a project closed together when it starts with the app (ADR-0010 A5): every waiting month up to and
 * including `upTo`, oldest first. The months after it stay as they are.
 * @throws MonthNotEndedError when `upTo` still runs, NothingToCloseError when no month up to it waits.
 */
export function baselineMonths(waiting: readonly IsoMonth[], upTo: IsoMonth, today: IsoDate): IsoMonth[] {
  if (!canCloseMonth(upTo, today)) throw new MonthNotEndedError(upTo);
  const months = [...new Set(waiting)].filter((m) => m <= upTo).sort();
  if (months.length === 0) throw new NothingToCloseError(upTo);
  return months;
}
