import { formatCount as count } from '@innovo/ui';
import { plural } from '@/shared/i18n';

/** Wording of the live scan and the manifest of the upload panel (v4 §14.3). UK English, ADR-0004. */
export const scanMessages = {
  label: 'Reading the file',
  reading: 'Reading your file…',
  stages: {
    workbook: 'Reading the workbook',
    format: 'Format',
    logType: 'Log type',
    project: 'Project',
    counts: 'Counting submittals',
  },
  pending: 'Reading',
  sheetList: 'Sheets of the workbook',
  sheetValue: (used: boolean, rows: number) =>
    `${used ? 'Used' : 'Ignored'} · ${plural(rows, 'row')}`,
  rowsRead: (n: number) => `Read · ${plural(n, 'row')}`,
  sheets: (n: number, used: string) => `${plural(n, 'sheet')} · using ${used}`,
  noCode: 'No Project Code',
  newProject: (label: string) => `New · ${label}`,
  toImport: (n: number) => `${count(n)} to import`,
  mapColumns: 'Columns to match',
  manifest: {
    title: 'What the file contains',
    numbers: 'What will be imported',
    toAdd: 'To add',
    toChange: 'To change',
    toRemove: 'To remove',
    rowsRead: (n: number) => `${plural(n, 'row')} read`,
    unchanged: (n: number) => `${count(n)} unchanged`,
    mep: (n: number) => `${plural(n, 'MEP row')} excluded`,
    warnings: (n: number) => plural(n, 'row warning'),
    held: (n: number) => `Held for review ${count(n)}`,
    heldNote: 'Imported for review: not counted until an administrator accepts them.',
    skipped: (n: number) => `Skipped ${count(n)} · no Submittal Ref. No.`,
    skippedMixed: (n: number) => `Skipped ${count(n)}`,
    skippedNote: 'Never imported.',
    columns: { sheet: 'Sheet', row: 'Row', ref: 'Ref', reason: 'Reason', missing: 'Missing' },
    noRef: 'No Ref',
    showAll: (n: number) => `Show all ${n}`,
    showLess: 'Show fewer',
    notListed: (shown: number, total: number) => `The first ${shown} of ${total} are listed.`,
    fileWarnings: 'File warnings',
  },
} as const;
