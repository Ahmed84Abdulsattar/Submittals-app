import type { ProjectDeletePreview } from '@innovo/contracts';
import { plural } from '@/shared/i18n';


/** Wording of "Delete project" (admin). Plain words; every line says what goes for good. */
export const deleteMessages = {
  section: {
    zone: 'Danger zone',
    title: 'Delete project',
    description:
      'Removes the project and everything recorded for it in this app, for good. The Excel files on SharePoint are not touched.',
    button: 'Delete project',
  },
  menu: {
    label: (name: string) => `Actions for ${name}`,
    button: 'Actions',
    open: 'Open',
    delete: 'Delete',
  },
  dialog: {
    title: (code: string) => `Delete project ${code}?`,
    intro: (name: string) => `${name} and everything below are removed for good. This cannot be undone.`,
    listLabel: 'What will be removed',
    loading: 'Counting what will be removed…',
    previewError: 'What will be removed could not be counted.',
    after: 'Uploading a file with this Project Code later starts a new, empty project.',
    sharePoint: 'If its logs are still in SharePoint, the project comes back by itself within a day. Remove or move the files there first.',
    confirmLabel: (code: string) => `Type ${code} to confirm`,
    confirmHint: 'Exactly as shown, to make sure you mean this project.',
    mismatch: 'This does not match the Project Code.',
    unarmed: (code: string) => `Type ${code} to delete`,
    armed: (code: string) => `Delete ${code}`,
    cancel: 'Cancel',
    done: (code: string) => `Project ${code} deleted`,
    busy: 'A sync of this project is running. Wait until it has finished, then try again.',
    failed: 'The project could not be deleted. Please try again.',
  },
} as const;

/** One line per thing that goes, in the order an admin thinks of them. Users keep their accounts. */
export function removedLines(p: ProjectDeletePreview): readonly { key: keyof ProjectDeletePreview; text: string }[] {
  return [
    { key: 'files', text: plural(p.files, 'uploaded or synced file', 'uploaded or synced files') },
    { key: 'submittals', text: plural(p.submittals, 'submittal row (every revision)', 'submittal rows (every revision)') },
    { key: 'comments', text: plural(p.comments, 'comment', 'comments') },
    { key: 'corrections', text: plural(p.corrections, 'Technical Manager correction', 'Technical Manager corrections') },
    { key: 'attachments', text: plural(p.attachments, 'attachment', 'attachments') },
    { key: 'reviewRows', text: plural(p.reviewRows, 'row to review', 'rows to review') },
    { key: 'monthSnapshots', text: plural(p.monthSnapshots, 'closed month report', 'closed month reports') },
    {
      key: 'members',
      text: `${plural(p.members, 'member loses', 'members lose')} access (their user accounts stay)`,
    },
  ];
}
