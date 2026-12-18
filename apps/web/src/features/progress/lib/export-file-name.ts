import type { SnapshotExportFormat } from '@innovo/contracts';

/** `month-end-i128-2026-10-sd.xlsx` (project code lower-cased, spaces replaced). */
export function exportFileName(projectCode: string, month: string, logType: string, format: SnapshotExportFormat): string {
  const code = projectCode.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  return `month-end-${code}-${month}-${logType.toLowerCase()}.${format}`;
}
