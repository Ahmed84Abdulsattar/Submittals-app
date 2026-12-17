import type { FileAction, FileStatus, ImportOutcome, ImportTrigger } from '@innovo/contracts';

/** Wording of the Files area (docs/product/import-area.md). Plain words: no "sync run", "source file", "superseded". */
export const filesMessages = {
  title: 'Files',
  backToImport: 'Import',
  subtitle: (total: number, zone: string) => `${total.toLocaleString('en-GB')} file${total === 1 ? '' : 's'} · ${zone}`,
  caption: 'Uploaded files',
  error: { title: 'The files could not be loaded' },
  empty: {
    title: 'No files yet',
    description: 'Upload an Excel log from the Import page and it will be listed here.',
    filtered: 'No files match',
    filteredHint: 'Clear the filters to see every file.',
  },
  noAccess: 'Only administrators can see the uploaded files.',
  filters: {
    project: 'Project',
    allProjects: 'All projects',
    log: 'Log',
    allLogs: 'All logs',
    status: 'Status',
    allStatuses: 'All statuses',
    uploadedBy: 'Uploaded by',
    anyone: 'Anyone',
    from: 'Uploaded from',
    to: 'Uploaded to',
    clear: 'Clear filters',
    label: 'Filter files',
    view: 'View',
    grouped: 'Grouped',
    list: 'List',
  },
  logs: { SD: 'Shop Drawings', MS: 'Materials', AB: 'As Built' },
  formats: { UNIFIED: 'Current template', LEGACY: 'Old format' },
  sharePointUser: 'SharePoint',
  origins: { UPLOAD: 'Uploaded by hand', SHAREPOINT: 'Read from SharePoint' },
  columns: {
    file: 'File',
    project: 'Project',
    log: 'Log',
    uploaded: 'Uploaded',
    status: 'Status',
    submittals: 'Submittals',
    review: 'To review',
  },
  group: (project: string, log: string) => `${project} · ${log}`,
  excelSaved: (when: string) => `Excel saved ${when}`,
  countWords: { added: 'added', changed: 'changed', removed: 'removed' },
  submittalCounts: (added: number, changed: number, removed: number) =>
    `${added} added, ${changed} changed, ${removed} removed`,
  refusedReason: 'Why it was refused',
  reviewLink: (count: number) => (count === 1 ? '1 row to review' : `${count} rows to review`),
} as const;

export const statusNames: Record<FileStatus, string> = {
  IN_USE: 'In use',
  WAITING: 'Waiting for you',
  REPLACED: 'Replaced',
  UNDONE: 'Undone',
  REFUSED: 'Refused',
};

export const statusHints: Record<FileStatus, string> = {
  IN_USE: 'The dashboard and register read this file now.',
  REPLACED: 'A newer file for the same project and log is in use. This one is kept for history.',
  UNDONE: 'An administrator undid it, so its submittals were taken out.',
  WAITING: 'Read, but not used yet: an administrator has to confirm or refuse it.',
  REFUSED: 'The file could not be read.',
};

/** The lifecycle track of a file (v4 §14.3). */
export const lifecycleMessages = {
  track: 'File lifecycle',
  uploaded: 'Uploaded',
  read: 'Read',
  inUse: 'In use',
  waiting: 'Waiting for you',
  refused: 'Refused',
  replaced: 'Replaced',
  undone: 'Undone',
  later: 'Replaced / Undone',
} as const;

export const detailMessages = {
  back: 'All files',
  notFound: { title: 'This file no longer exists', description: 'It may have been deleted.' },
  error: { title: 'The file could not be loaded' },
  summaryTitle: 'What this file did',
  titleBlock: 'About this file',
  overline: 'File',
  summary: {
    project: 'Project',
    log: 'Log',
    format: 'Format',
    uploadedBy: 'Uploaded by',
    uploadedAt: 'Uploaded at',
    excelSaved: 'Excel last saved',
    status: 'Status',
    added: 'Submittals added',
    changed: 'Submittals changed',
    removed: 'Submittals removed',
    skipped: 'Rows skipped (no Submittal Ref. No.)',
  },
  refused: {
    title: 'This file was refused',
    reason: 'Why it was refused',
    unknown: 'The reason was not recorded.',
    advice: 'Nothing from it was imported. Correct the file and upload it again, or delete it.',
  },
  waiting: {
    title: 'This file is waiting for you',
    explain: 'It has not been used yet. Confirm to use it, or refuse it and keep the current data.',
  },
  /** The file's own Dashboard sheet against the app (ADR-0027). */
  excelCheck: {
    title: 'Check against the Excel Dashboard',
    caption: 'Figures that differ, in Excel and in the app',
    figure: 'Figure',
    excel: 'Excel',
    app: 'App',
    notSaved: 'Not saved',
    agreesHint: 'Total, approved, under review, revise / rejected, overdue and approval rate are the same, before corrections made in the app.',
    differsHint: 'Compared before corrections made in the app. The app keeps its own figures; check the rows of the Excel.',
    reviewHint: (n: number) =>
      n === 1
        ? '1 row of this file waits for review. Excel counts it; the app counts it once it is accepted.'
        : `${n.toLocaleString('en-GB')} rows of this file wait for review. Excel counts them; the app counts them once they are accepted.`,
    notSavedHint: 'The file has no saved totals to compare with. Open it in Excel, save it and import it again.',
  },
  warningsTitle: 'Notes about this file',
  historyTitle: 'Import history',
  historyCaption: 'Every time this file was read',
  historyEmpty: 'This file has not been read yet.',
  history: {
    when: 'When',
    by: 'By',
    how: 'How',
    result: 'Result',
    changes: 'Submittals',
    system: 'Scheduled check',
  },
  actionsTitle: 'Actions',
  actionsNone: 'No action is available for this file.',
  adminOnly: 'Only administrators can change a file.',
} as const;

export const triggerNames: Record<ImportTrigger, string> = {
  SCHEDULE: 'Scheduled check',
  MANUAL: 'Checked by hand',
  UPLOAD: 'Uploaded',
};

export const outcomeNames: Record<ImportOutcome, string> = {
  IMPORTED: 'Imported',
  WAITING: 'Waiting for a decision',
  REFUSED: 'Refused',
  UNDONE: 'Undone',
  FAILED: 'Could not be read',
};

export const actionMessages: Record<
  FileAction,
  { button: string; title: string; confirm: string; done: string; failed: string }
> = {
  UNDO: {
    button: 'Undo import',
    title: 'Undo this import?',
    confirm: 'Undo import',
    done: 'Import undone',
    failed: 'The import could not be undone.',
  },
  REUSE: {
    button: 'Use this file again',
    title: 'Use this file again?',
    confirm: 'Use this file',
    done: 'The file is in use again',
    failed: 'The file could not be used again.',
  },
  DELETE: {
    button: 'Delete',
    title: 'Delete this file for good?',
    confirm: 'Delete file',
    done: 'File deleted',
    failed: 'The file could not be deleted.',
  },
};

export const dialogMessages = {
  cancel: 'Cancel',
  loading: 'Checking what this will do...',
  previewError: 'We could not check what this will do, so nothing was changed.',
  notAllowed: 'This cannot be done now.',
  willUse: (name: string) => `Afterwards the dashboard reads ${name}.`,
  affected: {
    UNDO: (n: number) => `${n} submittals leave the dashboard and register.`,
    REUSE: (n: number) => `${n} submittals come back to the dashboard and register.`,
  },
  /** "71 submittals, 3 comments and 1 correction will be removed": zero parts are left out. */
  removed: (c: { submittals: number; comments: number; corrections: number; attachments: number }) => {
    const part = (n: number, one: string, many: string) => (n === 0 ? null : `${n} ${n === 1 ? one : many}`);
    const parts = [
      part(c.submittals, 'submittal', 'submittals'),
      part(c.comments, 'comment', 'comments'),
      part(c.corrections, 'correction', 'corrections'),
      part(c.attachments, 'attachment', 'attachments'),
    ].filter((p): p is string => p !== null);
    if (parts.length === 0) return null;
    const last = parts.pop();
    return `${parts.length > 0 ? `${parts.join(', ')} and ` : ''}${last} will be removed.`;
  },
  permanent:
    'This cannot be undone. The file, its submittals and their comments, corrections and attachments are removed for good. The audit log keeps the history.',
  emptyLog: 'The dashboard and register will show no submittals for this log until a file is uploaded.',
} as const;

export const reviewMessages = {
  title: 'Rows to review',
  explain:
    'Rows to review are not counted until you accept them. Rows without a Submittal Ref. No. are always skipped.',
  caption: 'Rows held for review',
  empty: { title: 'Nothing to review', description: 'Every row of this file was read completely.' },
  emptyFiltered: { title: 'No rows here', description: 'Try another tab.' },
  error: { title: 'The rows to review could not be loaded' },
  tabs: { PENDING: 'To review', ACCEPTED: 'Accepted', REJECTED: 'Rejected' },
  tabsLabel: 'Show rows by decision',
  columns: {
    select: 'Select',
    file: 'Project',
    sheet: 'Sheet',
    row: 'Sheet!row',
    ref: 'Submittal Ref. No.',
    rev: 'Rev',
    missing: 'What is missing',
    decision: 'Decision',
    decide: 'Decide',
  },
  noRev: '-',
  selectRow: (ref: string, row: number) => `Select row ${row}, ${ref}`,
  selectAll: 'Select all rows on this page',
  decisions: { PENDING: 'Waiting', ACCEPTED: 'Accepted', REJECTED: 'Rejected' },
  decidedBy: (name: string, when: string) => `${name}, ${when}`,
  acceptSelected: 'Accept selected',
  rejectSelected: 'Reject selected',
  acceptAll: 'Accept all',
  accepted: (n: number) => (n === 1 ? '1 row accepted' : `${n} rows accepted`),
  rejected: (n: number) => (n === 1 ? '1 row rejected' : `${n} rows rejected`),
  failed: 'The decision could not be saved. Please try again.',
  selectedCount: (n: number) => `${n} selected`,
  acceptedLabel: (what: string) => `Accepted ${what}`,
  rejectedLabel: (what: string) => `Rejected ${what}`,
  rowsLabel: (n: number) => (n === 1 ? '1 row' : `${n} rows`),
  undo: 'Undo',
  rowTag: (sheet: string, row: number) => `${sheet}!${row}`,
  acceptRow: (ref: string, row: number) => `Accept row ${row}, ${ref}`,
  rejectRow: (ref: string, row: number) => `Reject row ${row}, ${ref}`,
  groupTitle: (missing: string, n: number) => `Missing ${missing} · ${n === 1 ? '1 row' : `${n} rows`}`,
  groupNothing: 'Nothing listed as missing',
  acceptGroup: 'Accept group',
  rejectGroup: 'Reject group',
  /** Start with the visible "Accept group" / "Reject group" (WCAG 2.5.3). */
  acceptGroupLabel: (missing: string) => `Accept group: every row missing ${missing}`,
  rejectGroupLabel: (missing: string) => `Reject group: every row missing ${missing}`,
  selectionBar: 'Selected rows',
  accept: 'Accept',
  reject: 'Reject',
  clear: 'Clear',
  allClear: 'No rows to review · every row was read',
  keysHint: 'j / k move · a accept · r reject · x select',
  keys: {
    group: 'Rows to review',
    next: 'Next row',
    previous: 'Previous row',
    accept: 'Accept the row',
    reject: 'Reject the row',
    select: 'Select the row',
  },
  pageTitle: 'Rows to review',
  pageSubtitle:
    'Rows held back because something is missing are not counted until you accept them. Rows without a Submittal Ref. No. are always skipped.',
  allFiles: 'All files',
  controls: 'Rows to review controls',
} as const;
