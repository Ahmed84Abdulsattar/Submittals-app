import type { LogType } from '@innovo/contracts';

const slug = (text: string): string => text.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');

/** `submittals-i-128-sd-2026-10-15.xlsx`: one file per log (D40); project code lower-cased, spaces replaced. */
export function exportFileName(projectCode: string, logType: LogType, date: Date): string {
  return `submittals-${slug(projectCode)}-${slug(logType)}-${date.toISOString().slice(0, 10)}.xlsx`;
}
