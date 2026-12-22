import { plural } from '@/shared/i18n';

/** Wording of the Users screen (UK English, ADR-0004). */
export const usersMessages = {
  pageTitle: 'Users',
  noAccess: {
    title: 'Only administrators manage users',
    message: 'Ask an administrator to create, change or disable an account.',
  },
  loadFailed: { title: 'Users could not be loaded', message: 'Check your connection and try again.' },
  empty: { title: 'No users yet', message: 'Create the first account.' },
  tableCaption: 'Users',
  createButton: 'New user',
  columns: {
    name: 'User',
    projects: 'Projects',
    actions: 'Actions',
  },
  roles: {
    ADMIN: 'Administrator',
    TECHNICAL_MANAGER: 'Technical Manager',
    ENGINEER: 'Engineer',
    VIEWER: 'Viewer',
  },
  status: { ACTIVE: 'Active', DISABLED: 'Disabled', mustChange: 'Temporary password' },
  allProjects: 'All projects',
  noProjects: 'None',
  moreProjects: (n: number) => `+${n}`,
  /** Spoken for "+n": the codes are in the tooltip, which a screen reader may not reach in time. */
  moreProjectsLabel: (codes: readonly string[]) => `+${codes.length} more: ${codes.join(', ')}`,
  search: 'Search',
  searchPlaceholder: 'Name or e-mail',
  noMatch: { title: 'No user matches', message: 'Check the name or the e-mail.' },
  found: (n: number) => plural(n, 'user found', 'users found'),
  groups: {
    admin: 'manages users, projects and month-end',
    correct: 'can correct log data',
    work: 'uploads logs, adds comments and issues',
    read: 'reads every screen',
    count: (n: number) => plural(n, 'user'),
  },
  actions: {
    menu: (name: string) => `Actions for ${name}`,
    edit: (name: string) => `Edit ${name}`,
    reset: (name: string) => `Reset password of ${name}`,
    disable: (name: string) => `Disable ${name}`,
    enable: (name: string) => `Enable ${name}`,
    editShort: 'Edit',
    resetShort: 'Reset password',
    disableShort: 'Disable',
    enableShort: 'Enable',
  },
  form: {
    email: 'Email',
    emailHint: (domain: string) => `Must end with @${domain}.`,
    name: 'Name',
    role: 'Role',
    projects: 'Projects',
    projectsHint: 'Administrators always see every project.',
    addProject: 'Type a code or name to add a project',
    noneChosen: 'No project chosen',
    allChosen: 'Every project is chosen',
    emailRequired: 'Enter an e-mail address.',
    emailInvalid: 'Enter a valid e-mail address.',
    emailDomain: (domain: string) => `E-mail must end with @${domain}.`,
    emailTaken: 'An account with this e-mail already exists.',
    nameRequired: 'Enter a name.',
    saveFailed: 'The change could not be saved. Check your connection and try again.',
    cancel: 'Cancel',
  },
  roleGuide: {
    title: 'What each role can do',
    abilities: {
      read: 'See projects, dashboards, registers and reports.',
      work: 'Add comments, attachments and issues; upload Excel logs and run syncs.',
      correct: 'Correct log data in the app, with a reason.',
      admin:
        'Everything above except corrections, plus users, new projects, month-end closing, old-format imports and undoing or deleting files.',
    },
  },
  create: {
    title: 'Create user',
    description: 'The system generates a temporary password; the user must change it at the first login.',
    submit: 'Create user',
  },
  edit: { title: (name: string) => `Edit ${name}`, submit: 'Save changes' },
  reset: {
    title: (name: string) => `Reset password of ${name}`,
    message:
      'The current password stops working, the account is unlocked and a new temporary password is generated. The user must change it at the next login.',
    submit: 'Reset password',
    failed: 'The password could not be reset. Try again.',
  },
  secret: {
    createdTitle: 'User created',
    resetTitle: 'Password reset',
    account: (email: string) => `Temporary password for ${email}`,
    warning:
      'You will not see this password again. Copy it now and give it to the user in person or by a secure channel. They must change it at their first login.',
    copy: 'Copy password',
    copied: 'Copied',
    copyFailed: 'Copy failed: select the password and copy it by hand.',
    done: 'I have saved the password',
    shownOnce: 'Shown once · hidden when you close this',
    confirmClose: 'You have not copied the password and it cannot be shown again. Close anyway?',
  },
  disable: {
    title: (name: string) => `Disable ${name}?`,
    message: (name: string) =>
      `${name} is signed out at once and cannot sign in again until an administrator enables the account. Everything they entered stays: comments, issues, corrections and the history.`,
    submit: 'Disable user',
    /** In the menu of your own row, in place of the action. */
    ownAccount: 
      'Your own password: use Change password in the menu at the bottom of the side panel. Another administrator can disable this account.',
    failed: 'The user could not be disabled. Try again.',
  },
  ownRole: 'You cannot change your own role. Another administrator can.',
  statusChange: {
    disabled: (name: string) => `${name} was disabled`,
    enabled: (name: string) => `${name} was enabled`,
    lastAdmin: 'The last active administrator cannot be disabled or demoted.',
    failed: 'The status could not be changed. Try again.',
    saving: (name: string) => `Changing the status of ${name}`,
    undo: 'Undo',
  },
  updated: (name: string) => `${name} was updated`,
} as const;
