import type { LogType } from '@innovo/contracts';

const slug = (text: string): string => text.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');

/** `submittals-i-128-sd-2026-10-15.xlsx`: one file per log (D40); project code lower-cased, spaces replaced. */
export function exportFileName(projectCode: string, logType: LogType, date: Date): string {
  return `submittals-${slug(projectCode)}-${slug(logType)}-${date.toISOString().slice(0, 10)}.xlsx`;
}

/** Saves a Blob through a temporary object URL (works offline, no server round trip). */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
