import { LOG_TYPE_NAMES } from '@innovo/contracts';
import { formatCount as n } from '@innovo/ui';
import { plural } from '../i18n';

/** "557 submittals", or the rows when the submittals were not counted for this file. */
const size = (submittals: number | null, rowCount: number): string =>
  submittals === null ? plural(rowCount, 'row') : plural(submittals, 'submittal');

interface Amount {
  readonly submittals: number | null;
  readonly rows: number;
}
const amount = (a: Amount): string => size(a.submittals, a.rows);

/** What a file that waits for an administrator does when it is confirmed: the same words on the Import page and the file's own page. */
export const waitingFileMessages = {
  logNames: LOG_TYPE_NAMES,
  changes: (added: number, changed: number, removed: number) =>
    `Would add ${n(added)}, change ${n(changed)} and remove ${plural(removed, 'row')}.`,
  switches: (file: Amount, old: Amount) =>
    `First file in the current template for this log. It brings ${amount(file)} and puts the old-format log aside (${amount(old)}).`,
  decide: {
    confirm: 'Confirm',
    reject: 'Refuse',
    confirmFor: (name: string) => `Confirm ${name}`,
    rejectFor: (name: string) => `Refuse ${name}`,
    confirmed: 'File confirmed and in use',
    rejected: 'File refused',
  },
  dialog: {
    title: 'Use this file?',
    facts: 'What you are confirming',
    project: 'Project',
    log: 'Log',
    file: 'File',
    switchIntro: (project: string, log: string) => `${project} ${log} still runs on an old-format log. When you confirm:`,
    putAside: (old: Amount) =>
      `The old-format log is put aside: its ${amount(old)} stay as history and no longer count on the dashboard, in the register and in reports.`,
    brings: (file: Amount) => `This file takes its place with ${amount(file)}.`,
    projectFacts: "The project's name, review days and lists are taken from this file.",
    noOldUploads: 'This log takes no more old-format uploads.',
    undo: "You can go back: Undo import on this file's page brings the old-format log back. The project's name, review days and lists then stay as this file set them.",
    removes: (removed: number) =>
      `${plural(removed, 'row')} of the file in use ${removed === 1 ? 'is not in this one. It leaves' : 'are not in this one. They leave'} the dashboard and the register.`,
    previous: "You can go back: Undo import on this file's page uses the previous file again.",
    cancel: 'Cancel',
    confirm: 'Confirm and use this file',
    failed: 'The decision could not be saved. Please try again.',
  },
} as const;
