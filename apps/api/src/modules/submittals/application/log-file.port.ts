import type { LogType } from '@innovo/domain';

/**
 * The Excel behind a log, as an export quotes it ("Excel last saved", next to Overdue Days as on the KPIs): the
 * last-saved time of the project's unified file in use for the log; null when the log has none.
 */
export interface LogFileReader {
  lastSavedAt(projectId: string, logType: LogType): Promise<Date | null>;
}
export const LOG_FILE_READER = Symbol('LOG_FILE_READER');
