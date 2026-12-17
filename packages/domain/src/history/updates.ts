import type { ConsultantCode } from '../codes';
import type { FieldValue } from '../corrections/types';
import { daysBetween, type IsoDate } from '../dates';
import type { EvaluatedRow } from '../evaluate/types';
import { categoryOf, type ProjectSettings } from '../project';
import { titleOfRow } from '../submittal';

/** What the Excel files changed in a log during a period (docs/05 section 18), from the recorded changes (ADR-0024). */
export type UpdateGroupId =
  | 'APPROVED'
  | 'REJECTED'
  | 'SUBMITTED'
  | 'NEWLY_OVERDUE'
  | 'NEW'
  | 'PLAN_MOVED'
  | 'OTHER'
  | 'REMOVED';

/** The order they are read in: the consultant's answers first. */
const GROUPS: readonly UpdateGroupId[] = ['APPROVED', 'REJECTED', 'SUBMITTED', 'NEWLY_OVERDUE', 'NEW', 'PLAN_MOVED', 'OTHER', 'REMOVED'];

export type UpdatePeriod = 'LATEST' | 'WEEK' | 'MONTH';

export interface LoggedRow {
  readonly id: string;
  /** ISO timestamps of the file that brought the row, and of the one it was missing from. */
  readonly createdAt: string;
  readonly removedAt: string | null;
  readonly ev: EvaluatedRow;
}

/** Where a row was last read from. */
export type FiledRow = Pick<LoggedRow, 'createdAt' | 'removedAt'> & { readonly fileName: string };

export interface LoggedChange {
  readonly submittalId: string;
  readonly field: string;
  readonly oldValue: FieldValue;
  readonly newValue: FieldValue;
  /** ISO timestamp. */
  readonly changedAt: string;
}

export interface UpdateItem {
  readonly id: string;
  readonly submittalRef: string;
  readonly rev: number;
  readonly title: string | null;
  readonly subcontractor: string | null;
  /** The old and new code or date; the overdue days of a newly overdue row (after only); null when it says nothing. */
  readonly before: FieldValue;
  readonly after: FieldValue;
}

export interface UpdateGroup {
  readonly id: UpdateGroupId;
  readonly items: readonly UpdateItem[];
}

/** One file writes its rows and changes within a moment: everything this close to the newest record is the latest file. */
const ONE_FILE_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
const PERIOD_DAYS: Readonly<Record<Exclude<UpdatePeriod, 'LATEST'>, number>> = { WEEK: 7, MONTH: 30 };

/** The moment a period starts. LATEST: the newest file that changed the log; null when no file ever did. */
export function periodStart(period: UpdatePeriod, last: LatestFile | null, now: string): string | null {
  if (period !== 'LATEST') return new Date(Date.parse(now) - PERIOD_DAYS[period] * DAY_MS).toISOString();
  return last === null ? null : new Date(Date.parse(last.readAt) - ONE_FILE_MS).toISOString();
}

type Net = Map<string, { before: FieldValue; after: FieldValue }>;

/** First old and last new value per field; a field that ended where it began did not change. */
function netChanges(changes: readonly LoggedChange[]): Map<string, Net> {
  const byRow = new Map<string, Net>();
  for (const c of [...changes].sort((a, b) => a.changedAt.localeCompare(b.changedAt))) {
    const net: Net = byRow.get(c.submittalId) ?? new Map();
    const known = net.get(c.field);
    net.set(c.field, { before: known === undefined ? c.oldValue : known.before, after: c.newValue });
    byRow.set(c.submittalId, net);
  }
  for (const net of byRow.values()) for (const [field, v] of net) if (v.before === v.after) net.delete(field);
  return byRow;
}

type Placed = readonly [UpdateGroupId, before: FieldValue, after: FieldValue];

/** The one group of a changed row: an answer says more than a submission, and that more than a moved date. */
function placeChange(net: Net, settings: ProjectSettings): Placed | null {
  const code = net.get('consultantCode');
  if (code !== undefined && code.after !== null) {
    const category = categoryOf(code.after as ConsultantCode, settings);
    if (category === 'APPROVED' || category === 'REJECTED') return [category, code.before, code.after];
  }
  const sent = net.get('dateSubmitted');
  if (sent !== undefined && sent.before === null) return ['SUBMITTED', null, sent.after];
  const planned = net.get('plannedSubmissionDate');
  if (planned !== undefined) return ['PLAN_MOVED', planned.before, planned.after];
  return net.size === 0 ? null : ['OTHER', null, null];
}

export interface LatestFile {
  readonly name: string;
  /** ISO timestamp. */
  readonly readAt: string;
}

/** The newest file that changed the log: one that brought a row, changed one or no longer has one. */
export function latestFile(rows: readonly FiledRow[], change: LatestFile | null): LatestFile | null {
  // A removed row still names the file it was last in; the rows still there name the one that dropped it.
  const current = rows.find((r) => r.removedAt === null)?.fileName;
  let last = change;
  for (const { createdAt, removedAt, fileName } of rows) {
    if (last === null || createdAt > last.readAt) last = { name: fileName, readAt: createdAt };
    if (removedAt !== null && removedAt > last.readAt) last = { name: current ?? fileName, readAt: removedAt };
  }
  return last;
}

export interface UpdatesInput {
  /** The live rows of one log and those removed from it; never retired legacy rows. */
  readonly rows: readonly LoggedRow[];
  readonly changes: readonly LoggedChange[];
  readonly since: string;
  readonly settings: ProjectSettings;
}

/**
 * True when the review time ended in the period: the row is overdue from the day after its due date. Overdue Days itself
 * cannot tell, because it stands still between two files.
 */
const ranOut = (dueDate: IsoDate | null, from: IsoDate): boolean => dueDate !== null && daysBetween(from, dueDate) >= -1;

/**
 * The rows the files touched since a moment, each in one group; a row that became overdue in that time is listed there as
 * well, since nothing in the file has to change for it. Empty groups are left out.
 */
export function updatesSince({ rows, changes, since, settings }: UpdatesInput): UpdateGroup[] {
  const net = netChanges(changes.filter((c) => c.changedAt >= since));
  const groups = new Map<UpdateGroupId, UpdateItem[]>(GROUPS.map((id) => [id, []]));
  const from = since.slice(0, 10);
  for (const { id, createdAt, removedAt, ev } of rows) {
    const { submittalRef, rev, subcontractor } = ev.row;
    const add = ([group, before, after]: Placed) =>
      groups.get(group)?.push({ id, submittalRef, rev, title: titleOfRow(ev.row), subcontractor, before, after });
    if (removedAt !== null) {
      if (removedAt >= since && createdAt < since) add(['REMOVED', null, null]);
      continue;
    }
    const placed: Placed | null = createdAt >= since ? ['NEW', null, ev.status] : placeChange(net.get(id) ?? new Map(), settings);
    if (placed !== null) add(placed);
    if (ev.revisionState === 'L' && ev.overdue && ranOut(ev.dueDate, from)) add(['NEWLY_OVERDUE', null, ev.overdueDays]);
  }
  return [...groups].filter(([, items]) => items.length > 0).map(([id, items]) => ({ id, items }));
}

export interface UpdateCounts {
  /** The groups added up: the number on the tab of the project's own page. */
  readonly listed: number;
  readonly groups: Readonly<Record<UpdateGroupId, number>>;
}

const perGroup = (of: (id: UpdateGroupId) => number) => Object.fromEntries(GROUPS.map((id) => [id, of(id)])) as Record<UpdateGroupId, number>;

/** How many rows each group holds, the empty ones as 0: one line per project on the Updates page of every project. */
export function countUpdates(groups: readonly UpdateGroup[]): UpdateCounts {
  const counts = new Map(groups.map(({ id, items }) => [id, items.length]));
  return { listed: groups.reduce((sum, g) => sum + g.items.length, 0), groups: perGroup((id) => counts.get(id) ?? 0) };
}

/** The numbers of several projects together. */
export function sumUpdates(all: readonly UpdateCounts[]): UpdateCounts {
  const sum = (of: (counts: UpdateCounts) => number) => all.reduce((total, counts) => total + of(counts), 0);
  return { listed: sum((c) => c.listed), groups: perGroup((id) => sum((c) => c.groups[id])) };
}
