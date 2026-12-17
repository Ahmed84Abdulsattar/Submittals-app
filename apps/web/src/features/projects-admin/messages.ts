import type { FileStatus, ProjectStatus } from '@innovo/contracts';

/** Wording of the admin Projects area (docs/product/import-area.md section 3). Plain words only. */
export const projectsMessages = {
  title: 'Projects',
  count: (n: number) => (n === 1 ? '1 project' : `${n} projects`),
  pending: (n: number) => `${n} pending`,
  archived: (n: number) => `${n} archived`,
  caption: 'All projects',
  all: 'All',
  search: 'Search',
  searchPlaceholder: 'Code or name',
  found: (n: number) => (n === 1 ? '1 project found' : `${n} projects found`),
  noMatch: { title: 'No project matches', description: 'Change the search or the status.', clear: 'Show all projects' },
  showing: (n: number, total: number) => `Showing ${n} of ${total} projects`,
  more: 'Show more',
  noAccess: 'Only administrators can manage projects.',
  error: { title: 'The projects could not be loaded' },
  empty: { title: 'No projects yet', description: 'A project is created when you upload its first Excel log.' },
  columns: {
    project: 'Project',
    status: 'Status',
    file: (log: string) => `${log} file`,
    submittals: 'Submittals',
    lastImport: 'Last import',
    members: 'Members',
  },
  log: 'Log',
  noFile: 'No file',
  rowsToReview: (count: number) => (count === 1 ? '1 row to review' : `${count} rows to review`),
  never: 'Never',
  none: '-',
  open: (name: string) => `Open ${name}`,
} as const;

export const projectStatusNames: Record<ProjectStatus, string> = {
  ACTIVE: 'Active',
  PENDING: 'Pending',
  ARCHIVED: 'Archived',
};

export const projectStatusHints: Record<ProjectStatus, string> = {
  ACTIVE: 'Shown on the dashboards.',
  PENDING: 'Waiting for an administrator to approve it. Only administrators see it.',
  ARCHIVED: 'Hidden from the dashboards and read-only.',
};

export const fileStatusNames: Record<FileStatus, string> = {
  IN_USE: 'In use',
  WAITING: 'Waiting for you',
  REPLACED: 'Replaced',
  UNDONE: 'Undone',
  REFUSED: 'Refused',
};

export const settingsMessages = {
  back: 'All projects',
  notFound: { title: 'This project does not exist', description: 'Check the project code in the address.' },
  error: { title: 'The project could not be loaded' },
  details: {
    title: 'Details',
    description: 'The name and the rules this project is read with.',
    name: 'Name',
    reviewDaysRev0: 'Review days, first submission',
    reviewDaysResubmission: 'Review days, resubmission',
    rejectionTarget: 'Rejection target (%)',
    excelAge: 'Excel is old after (days)',
    excelAgeHint: 'The dashboard marks a log whose Excel was saved longer ago than this.',
    rejectionHint: 'The share of submittals returned for revision that the project aims to stay under.',
    save: 'Save changes',
    saved: 'Project saved',
    failed: 'The project could not be saved. Please try again.',
    invalidName: 'Enter a name.',
    invalidDays: 'Enter a whole number of days from 1 to 365.',
    invalidTarget: 'Enter a percentage from 0 to 100.',
  },
  status: {
    activate: 'Activate',
    archive: 'Archive',
    approve: 'Approve',
    cancel: 'Cancel',
    archiveTitle: 'Archive this project?',
    archiveBody: (name: string) =>
      `${name} will be hidden from the dashboards and become read-only. Its files and submittals are kept, and you can activate it again.`,
    activateTitle: 'Activate this project?',
    activateBody: (name: string) => `${name} will appear on the dashboards again and can be changed.`,
    approveTitle: 'Approve this project?',
    approveBody: (name: string, members: number) =>
      members === 0
        ? `${name} will appear on the dashboards. Only administrators can see it until you choose its members.`
        : `${name} will appear on the dashboards for ${members} ${members === 1 ? 'member' : 'members'} and the administrators.`,
    done: { activate: 'Project activated', archive: 'Project archived', approve: 'Project approved' },
    failed: 'The status could not be changed. Please try again.',
  },
  members: {
    title: 'Members',
    description: 'People who can see this project. Administrators always can.',
    legend: 'Who can see this project',
    none: 'There are no other users yet.',
    add: 'Type a name or e-mail to add a person',
    noneChosen: 'No members yet: only administrators see this project.',
    allChosen: 'Every user is a member',
    save: 'Save members',
    saved: 'Members saved',
    failed: 'The members could not be saved. Please try again.',
    usersError: 'The users could not be loaded.',
  },
  photo: {
    title: 'Project photo',
    description: 'Shown whole on the dashboards, and small on the Projects page and next to the project name.',
    label: 'Project photo',
    change: 'Change photo',
    add: 'Add photo',
    editorTitle: 'Project photo',
    editorDescription: 'Choose a JPG, PNG or WebP photo and drag the dot to pick what the small pictures show. Nothing changes until you save.',
    save: 'Save',
    cancel: 'Cancel',
    saving: 'Saving photo…',
    willRemove: 'The photo will be removed when you save.',
    saved: 'Photo saved',
    removed: 'Photo removed',
    uploadFailed: 'The photo could not be uploaded. Please try again.',
    focusFailed: 'The focal point could not be saved. Please try again.',
    removeFailed: 'The photo could not be removed. Please try again.',
    none: 'This project has no photo yet.',
    readOnly: 'Only administrators can change the photo.',
  },
  files: { title: 'Files of this project' },
  review: { title: 'Rows to review' },
  upload: 'Upload a file for this project',
  uploadHint: 'The project is found from the Project Code inside the file.',
} as const;
