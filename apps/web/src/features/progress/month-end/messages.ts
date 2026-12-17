import { MONTH_REPORT_CONFIRM_DAYS, type MonthCheckId, type MonthFigureId, type MonthReportText } from '@innovo/domain';

interface CheckWording {
  ok: (log: string) => string;
  warn: (count: number, log: string) => string;
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const CHECKS: Record<MonthCheckId, CheckWording> = {
  FILE_SAVED_AFTER_MONTH_END: {
    ok: (log) => `The ${log} log was saved after the month ended.`,
    warn: (_, log) => `The ${log} log was last saved before the month ended, so late changes may be missing.`,
  },
  NO_CONFLICTS: {
    ok: () => 'No correction conflicts with the Excel.',
    warn: (n) => `${plural(n, 'correction conflicts', 'corrections conflict')} with the Excel. The Technical Manager decides ${n === 1 ? 'it' : 'them'}.`,
  },
  ROWS_REVIEWED: {
    ok: () => 'No row waits for review.',
    warn: (n) => `${plural(n, 'row waits', 'rows wait')} for review and ${n === 1 ? 'is' : 'are'} not counted.`,
  },
  REPORT_WRITTEN: { ok: () => 'Notes are written.', warn: () => 'No notes yet. They are optional.' },
};

const FIGURES: Record<MonthFigureId, string> = {
  TOTAL: 'Total',
  APPROVED: 'Approved',
  UNDER_REVIEW: 'Under review',
  REVISE_OR_REJECTED: 'Revise / rejected',
  OVERDUE: 'Overdue',
  LATE_VS_PLAN: 'Late vs plan',
  APPROVAL_RATE: 'Approval rate',
};

const FIELDS: Record<keyof MonthReportText, string> = {
  technicalIssues: 'Technical issues and how they were solved',
  actionsTaken: 'Actions taken',
  impactNotes: 'Impact',
};

/** Wording of the Month-end page and of the written report (ADR-0004, ADR-0010 A4). */
export const monthEndMessages = {
  title: 'Month-end',
  intro: `Check the figures of each ended month, add your notes and confirm. A draft nobody confirms within ${MONTH_REPORT_CONFIRM_DAYS} days is closed automatically.`,
  running: (month: string, from: string) => `${month} is still running. It can be closed from ${from}, when its draft appears here.`,
  noAccessTitle: 'Only administrators close months',
  noAccessDescription: 'Closed months and their reports are on the Progress page.',
  openProgress: 'Open Progress',
  waiting: {
    heading: 'Waiting to be closed',
    auto: (date: string) => `Confirm by ${date}`,
    autoHint: 'after that day it is closed automatically',
    late: 'Could not be closed',
    lateHint: 'the automatic closing did not work, please confirm it yourself',
    count: (shown: number, n: number) => `${shown} of ${n}`,
    order: 'Earliest closing day first, then the newest month. A month without a day waits until you confirm it.',
    search: 'Search project',
    searchPlaceholder: 'Project code or name',
    months: 'Month',
    allMonths: 'All months',
    monthCount: (month: string, n: number) => `${month} (${n})`,
    noMatch: 'No waiting month matches.',
    clear: 'Show all',
    openNow: 'Open now',
    choose: 'Choose a month',
  },
  doneTitle: 'Every month is closed',
  doneDescription: 'The next drafts appear here on the 1st of the month.',
  draft: {
    heading: (project: string, month: string) => `${project}, ${month}`,
    auto: (date: string) => `Confirm by ${date}, then it is closed automatically. Until then the figures follow the logs.`,
    late: 'The automatic closing did not work. Please check the month and confirm it yourself.',
    manual: 'Not closed automatically: it waits until you confirm it. Until then the figures follow the logs.',
    running: 'This month is still running. You can already write notes; it can be closed once it has ended.',
    future: 'This month has not started yet.',
    noLogs: 'This project has no submittals up to this month, so there is nothing to close.',
  },
  figures: {
    heading: 'Figures to be closed',
    asAt: (date: string) => `As they stood on ${date}. What was submitted or answered after that day counts in the next month. Overdue is counted up to that day too, so it can differ from the Excel, which counts up to today.`,
    caption: 'Figures of the month by log',
    log: 'Log',
    total: 'Total',
    approved: 'Approved',
    underReview: 'Under review',
    reviseOrRejected: 'Revise / rejected',
    overdue: 'Overdue',
    approvalRate: 'Approval rate',
    closed: (version: number) => `Already closed (v${version})`,
    since: (month: string) => `Change since ${month}`,
    noChange: 'No change',
  },
  change: {
    heading: (month: string) => `Change since ${month}`,
    description: 'Against the last month that was closed before this one.',
    figure: 'Figure',
    change: 'Change',
    unknown: 'Not known',
    figures: FIGURES,
  },
  checks: { heading: 'Checks', good: 'OK:', look: 'Look at this:', optional: 'Optional:', open: 'Open Import', items: CHECKS },
  issues: {
    heading: 'Issues of the month',
    description: 'Issues raised or closed in this month that name the project. They are added by themselves.',
    none: 'No issue names this project in this month.',
    raised: (date: string) => `Raised ${date}`,
    closed: (date: string) => `closed ${date}`,
    resolution: 'How it was solved',
    actions: 'Actions taken',
  },
  text: {
    heading: 'Your notes',
    description: 'Optional. They become part of the report and its PDF and Excel files.',
    fields: FIELDS,
    saving: 'Saving…',
    saved: 'Saved',
    autosave: 'Saved when you leave a box',
    failed: 'The notes could not be saved.',
  },
  confirm: {
    button: (month: string) => `Confirm and close ${month}`,
    warnings: (n: number) => `${plural(n, 'check needs', 'checks need')} a look. You can still confirm.`,
    ready: 'All checks are fine.',
    hint: 'Figures, issues and notes are kept as they are now. A later change needs a reason and keeps this version.',
    failed: 'The month could not be closed.',
    toast: (project: string, month: string) => `${project}: ${month} closed`,
  },
  older: {
    button: 'Close old months together',
    title: 'Close old months together',
    description:
      'For the months from before the project used the app. Each month shows where the project stood on its last day, worked back from the dates in the log, so it is marked “Reconstructed at go-live”. Months that are closed already do not change.',
    project: 'Project',
    upTo: 'Up to and including',
    upToHint: 'Leave the last month out if you want to write its report first.',
    preview: 'Months that will be closed',
    count: (n: number) => `${plural(n, 'month', 'months')} will be closed:`,
    reason: 'Reason',
    reasonHint: 'At least 10 characters. It is kept with every month.',
    confirm: (n: number) => `Close ${plural(n, 'month', 'months')}`,
    cancel: 'Cancel',
    failed: 'Not every month could be closed. The months already done stay closed; you can try again.',
    toast: (project: string, n: number) => `${project}: ${plural(n, 'month', 'months')} closed`,
  },
  closed: {
    title: (project: string, month: string) => `${project}, ${month} is closed`,
    description: 'The report is ready for everyone on the project.',
    open: 'Open the report',
    next: (project: string, month: string) => `Next: ${project}, ${month}`,
  },
  report: {
    heading: 'Written report',
    empty: 'No notes were written for this month.',
    noIssues: 'No issue named this project in this month.',
    by: (name: string, when: string) => `Closed by ${name}, ${when}`,
    changedBy: (name: string, when: string) => `Changed by ${name}, ${when}`,
    system: 'the system',
    reason: (reason: string) => `Reason: ${reason}`,
    edit: 'Change notes',
    editTitle: (month: string) => `Change the notes of ${month}`,
    editDescription: 'The figures stay as they were closed. The change is kept as a new version with your reason.',
    reasonLabel: 'Reason',
    reasonHint: 'At least 10 characters. It is kept in the version history.',
    save: 'Save as new version',
    cancel: 'Cancel',
    savedToast: 'Notes changed',
    failed: 'The notes could not be saved.',
    stillOpen: 'Other logs of this month are still open.',
    reopened: 'This month was closed. A log has new data for it since then, so it needs closing too. The closed report is kept.',
    finish: 'Review and close them',
  },
} as const;
