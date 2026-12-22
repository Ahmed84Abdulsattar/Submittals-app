import { LOG_TYPE_NAMES } from '@innovo/contracts';

/** Wording of the command palette and the shortcut sheet (v4 §14.5). */
export const commandMessages = {
  title: 'Command palette',
  placeholder: 'Search pages, projects, submittals, files',
  empty: 'Nothing matches',
  emptyNewest: (n: number) => `Nothing matches. Only the newest ${n} files are searched here; the Files page lists them all.`,
  searching: 'Searching submittals…',
  groups: {
    pages: 'Jump to',
    projects: 'Projects',
    submittals: 'Submittals',
    files: 'Files',
    /** When there are more: the palette looks through the newest ones only. */
    newestFiles: (n: number) => `Newest ${n} files`,
    actions: 'Actions',
  },
  actions: {
    upload: 'Upload Excel',
    shortcuts: 'Keyboard shortcuts',
    signOut: 'Sign out',
  },
  signingOut: 'Signing out…',
  signOutFailed: 'You could not be signed out. Try again.',
  logTypes: LOG_TYPE_NAMES,
  projectActions: { register: 'Register', progress: 'Progress', settings: 'Settings' },
  tokens: { project: 'Project', status: 'Status', log: 'Log' },
  recent: 'Recent',
  noStatus: 'No status',
  sheet: {
    title: 'Keyboard shortcuts',
    close: 'Close',
    general: 'General',
    goTo: 'Go to',
    tables: 'Tables and rows to review',
    palette: 'Open the command palette',
    sheet: 'Show this list',
    search: 'Search on this page',
    then: 'then',
    move: 'Move down / up',
    accept: 'Accept the row',
    reject: 'Reject the row',
    select: 'Select the row',
  },
} as const;
