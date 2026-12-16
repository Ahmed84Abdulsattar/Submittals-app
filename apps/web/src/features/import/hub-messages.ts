import type { FileStatus, LogType } from '@innovo/contracts';

/** Wording of the Import hub (docs/product/import-area.md section 4). Plain words only. */
export const hubMessages = {
  pageTitle: 'Import',
  note: 'Upload an Excel log. The project and the log are found from the file itself.',
  attention: {
    title: 'Needs your attention',
    description: 'Files waiting for a decision, logs that could not be read, rows not counted yet and months to close.',
    error: 'The list could not be loaded',
    allClear: 'All clear',
    allClearHint: 'No file is waiting, every log was read, no row needs a decision and every ended month is closed.',
    waitingTitle: (n: number) => (n === 1 ? '1 file is waiting for you' : `${n} files are waiting for you`),
    waitingLine: (added: number, changed: number, removed: number) =>
      `Would add ${added}, change ${changed} and remove ${removed} submittals.`,
    confirm: 'Confirm',
    reject: 'Refuse',
    confirmFor: (name: string) => `Confirm ${name}`,
    rejectFor: (name: string) => `Refuse ${name}`,
    confirmed: 'File confirmed and in use',
    rejected: 'File refused',
    failed: 'The decision could not be saved. Please try again.',
    review: (n: number) => (n === 1 ? '1 row to review' : `${n} rows to review`),
    reviewHint: 'Not counted on dashboards until you accept them.',
    reviewLink: 'Review rows',
    failedTitle: (n: number) => (n === 1 ? '1 log could not be read' : `${n} logs could not be read`),
    failedHint: 'The last good data stays on the dashboards until a newer file is read.',
    failedWhen: (when: string) => `Tried ${when}`,
    failedNoReason: 'The file could not be read.',
    monthsTitle: (n: number) => (n === 1 ? '1 ended month is not closed' : `${n} ended months are not closed`),
    monthsHint: 'Check each month on the Month-end page and confirm it.',
    monthsAll: (n: number) => `All ${n} open months`,
    monthLink: (code: string, month: string, logs: string) => `Close ${month} for ${code}, ${logs}`,
    monthsError: 'The months to close could not be loaded',
  },
  recent: {
    title: 'Recent files',
    description: 'The last five files.',
    all: 'All files',
    empty: { title: 'No files yet', description: 'Upload the first Excel log to get started.' },
    error: 'The recent files could not be loaded',
    uploadedBy: (name: string) => `by ${name}`,
    sharePoint: 'from SharePoint',
  },
} as const;

export const hubStatusNames: Record<FileStatus, string> = {
  IN_USE: 'In use',
  WAITING: 'Waiting for you',
  REPLACED: 'Replaced',
  UNDONE: 'Undone',
  REFUSED: 'Refused',
};

export const hubStatusHints: Record<FileStatus, string> = {
  IN_USE: 'The dashboard and register read this file now.',
  REPLACED: 'A newer file for the same project and log is in use. This one is kept for history.',
  UNDONE: 'An administrator undid it, so its submittals were taken out.',
  WAITING: 'A SharePoint file that needs an administrator to confirm or refuse it.',
  REFUSED: 'The file could not be read.',
};

/** Which log a file is for, beside its project code (the three logs stay apart, D40). */
export const hubLogNames: Record<LogType, string> = {
  SD: 'Shop Drawings',
  MS: 'Materials',
  AB: 'As Built',
};
