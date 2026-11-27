import type { SnapshotExportFormat } from '@innovo/contracts';

/** `month-end-i128-2026-10-sd.xlsx` (project code lower-cased, spaces replaced). */
export function exportFileName(projectCode: string, month: string, logType: string, format: SnapshotExportFormat): string {
  const code = projectCode.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  return `month-end-${code}-${month}-${logType.toLowerCase()}.${format}`;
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
