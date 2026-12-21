import type { ExportPeriod, LogType, LookAhead, SubmittalExportQuery } from '@innovo/contracts';
import type { MetaLine } from '@innovo/importer';

/**
 * The lines above an exported table (title and meta): which project, log, period and filters the sheet holds, when it was
 * exported and when the Excel was last saved. Dates go as Date values: the writer shows them in the app's one style
 * ("19 Oct 2026 · 09:00", business time zone) as real Excel date-times.
 */

/** "Shop Drawings", "Materials", "As Built": the name of a log wherever a screen shows it. */
export const LOG_NAMES: Readonly<Record<LogType, string>> = { SD: 'Shop Drawings', MS: 'Materials', AB: 'As Built' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "Jan 2026" of "2026-01". */
export function monthName(month: string): string {
  const [year, at = 0] = month.split('-').map(Number);
  return `${MONTHS[at - 1] ?? ''} ${year}`;
}

/** "Whole project", "Jan 2026" or "Jan 2026 – Mar 2026". */
export function periodText({ fromMonth, toMonth }: ExportPeriod): string {
  if (fromMonth === undefined || toMonth === undefined) return 'Whole project';
  return fromMonth === toMonth ? monthName(fromMonth) : `${monthName(fromMonth)} – ${monthName(toMonth)}`;
}

const LOOK_AHEAD: Readonly<Record<LookAhead, string>> = {
  SUBMIT_14: 'Planned for submission in the next 14 days',
  SUBMIT_28: 'Planned for submission in the next 28 days',
  RETURN_14: 'Due back in the next 14 days',
  RETURN_28: 'Due back in the next 28 days',
};

type ExportFilters = Omit<SubmittalExportQuery, 'logType' | 'sort' | 'fromMonth' | 'toMonth'>;

const LIST_FILTERS = [
  ['discipline', 'Discipline'],
  ['group', 'Group'],
  ['category', 'Category'],
  ['subcontractor', 'Subcontractor'],
  ['status', 'Status'],
  ['revisionState', 'Latest / Superseded'],
  ['location1', 'Location 1'],
  ['location2', 'Location 2'],
  ['location3', 'Location 3'],
] as const satisfies readonly (readonly [keyof ExportFilters, string])[];

function overdueText({ overdue, overdueMin, overdueMax }: ExportFilters): string[] {
  const parts = overdue === true ? ['Overdue only'] : [];
  if (overdueMin !== undefined && overdueMax !== undefined) parts.push(`Overdue days: ${overdueMin} to ${overdueMax}`);
  else if (overdueMin !== undefined) parts.push(`Overdue days: at least ${overdueMin}`);
  else if (overdueMax !== undefined) parts.push(`Overdue days: at most ${overdueMax}`);
  return parts;
}

function switchesText(filters: ExportFilters): string[] {
  const parts: string[] = [];
  if (filters.rejectedTwice === true) parts.push('Rejected twice or more');
  if (filters.lateVsPlan === true) parts.push('Late vs plan');
  if (filters.lookAhead !== undefined) parts.push(LOOK_AHEAD[filters.lookAhead]);
  if (filters.includeRetired === true) parts.push('Including retired legacy rows');
  if (filters.includeRemoved === true) parts.push('Including rows removed from the file');
  if (filters.q !== undefined && filters.q.trim() !== '') parts.push(`Search: "${filters.q.trim()}"`);
  return parts;
}

/** "Discipline: AR, ST; Overdue only; Search: "door"", or "None". */
export function filtersText(filters: ExportFilters): string {
  const lists = LIST_FILTERS.flatMap(([key, label]) => {
    const values = filters[key];
    return values === undefined || values.length === 0 ? [] : [`${label}: ${values.join(', ')}`];
  });
  const parts = [...lists, ...overdueText(filters), ...switchesText(filters)];
  return parts.length === 0 ? 'None' : parts.join('; ');
}

export interface ExportedProject {
  readonly code: string;
  readonly name: string;
}

/** "i128 · Shop Drawings register" */
export const registerTitle = (code: string, logType: LogType): string => `${code} · ${LOG_NAMES[logType]} register`;

export interface ExportMetaInput {
  readonly project: ExportedProject;
  readonly logType?: LogType | undefined;
  /** Already readable: "Whole project", "Jan 2026 – Mar 2026", "October 2026". */
  readonly period: string;
  /** Lines after the period (a closed month: version, closing). */
  readonly details?: readonly MetaLine[] | undefined;
  /** Readable list or "None"; no line when absent (a snapshot has no filters). */
  readonly filters?: string | undefined;
  readonly exportedAt: Date;
  /** The Excel's last-saved time; null when the log has no file in use. */
  readonly lastSavedAt?: Date | null | undefined;
}

/** Project, Log, Period, details, Filters applied, Exported, Excel last saved (the lines without a value are left out). */
export function exportMeta(input: ExportMetaInput): MetaLine[] {
  const { project, logType, period, details = [], filters, exportedAt, lastSavedAt } = input;
  return [
    { label: 'Project', value: `${project.code} – ${project.name}` },
    ...(logType === undefined ? [] : [{ label: 'Log', value: LOG_NAMES[logType] }]),
    { label: 'Period', value: period },
    ...details,
    ...(filters === undefined ? [] : [{ label: 'Filters applied', value: filters }]),
    { label: 'Exported', value: exportedAt },
    ...(lastSavedAt === undefined ? [] : [{ label: 'Excel last saved', value: lastSavedAt ?? 'No file in use' }]),
  ];
}
