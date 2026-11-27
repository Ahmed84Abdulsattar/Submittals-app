/** Wording of the import screen (UK English, ADR-0004). Components read from here; no inline strings in JSX. */
export const importMessages = {
  pageTitle: 'Import',
  projectError: {
    title: 'The project could not be loaded',
    message: 'Check your connection and try again.',
  },
  resetFailed: 'The demo data could not be reset. Please try again.',
  reset: {
    title: 'Demo data',
    description:
      'Demo mode keeps its data in this browser. Reset it to start again from the seeded sample.',
    action: 'Reset demo data',
    groupLabel: 'Confirm reset',
    warning:
      'This replaces everything in the app with the seeded demo data. Imports and edits you made are lost.',
    confirm: 'Confirm reset',
    cancel: 'Cancel',
  },
  note: 'Use this when a log isn’t on SharePoint. Files uploaded here are not copied to SharePoint.',
  dialog: {
    open: 'Upload Excel',
    title: 'Upload Excel',
    description: 'Upload a log that is not on SharePoint.',
    kind: 'What are you uploading?',
    unified: 'Unified log (current template)',
    legacy: 'Old-format log',
    project: 'Project',
    projectDetect: 'Find from Project Code (C4)',
    projectDetectHint: 'A new Project Code creates a project that waits for admin approval.',
    projectChoose: 'Choose a project',
    chooseProject: 'Choose a project first, or create a new one.',
    newProject: 'New project',
  },
  start: {
    title: 'Get started',
    description:
      'There is no project yet. Upload a log and the project is created from the Project Code in the file (cell C4).',
    upload: 'Upload your first log',
  },
  upload: {
    title: 'Upload a log file',
    description:
      'The unified Shop Drawing, Material or As Built log (.xlsx). With no project chosen, the project is taken from the Project Code cell (C4), never from the file name.',
    file: 'Excel file (.xlsx)',
    logType: 'Log type',
    logAuto: 'Detect from the file',
    optionsLegend: 'Options',
    dryRun: 'Check only (dry run): report what would change, apply nothing',
    submit: 'Upload',
    chooseFile: 'Choose a file first.',
    failed: 'The upload failed. Please try again.',
    result: 'Result of the upload',
    sending: 'Uploading',
  },
  legacy: {
    title: 'Upload an old-format log (legacy)',
    description:
      'Transitional, admins only. Choose the legacy profile that reads this project’s old log; all revisions are imported and nothing is guessed.',
    profile: 'Legacy profile',
    profilePlaceholder: 'Detect the layout automatically',
    profileRequired: 'Choose a legacy profile.',
    noProfiles: 'No legacy profile is configured for this project and log type.',
    profilesError: 'The legacy profiles could not be loaded.',
    submit: 'Upload legacy file',
  },
  noPermission: 'You do not have permission to see the sync status.',
} as const;
