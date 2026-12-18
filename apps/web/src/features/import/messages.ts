/** Wording of the import screen (UK English, ADR-0004). Components read from here; no inline strings in JSX. */
export const importMessages = {
  projectError: {
    title: 'The project could not be loaded',
    message: 'Check your connection and try again.',
  },
  dialog: {
    open: 'Upload Excel',
  },
  start: {
    title: 'Get started',
    description:
      'There is no project yet. Upload a log and the project is created from the Project Code in the file (cell C4).',
    upload: 'Upload your first log',
  },
} as const;
