/** A link to a project the user cannot see. It must not say which project, nor whether it exists. */
export const linkMessages = {
  missing: (shown: string) => `This link is for a project you do not have access to, or that no longer exists. Showing ${shown} instead.`,
  /** A page of one project, left with none: it asks for one. */
  missingChoose: 'This link is for a project you do not have access to, or that no longer exists. Choose a project in the bar at the top of the page.',
  /** What is shown when the link leaves no project to name. */
  without: { all: 'all projects', months: 'the months waiting to be closed' },
} as const;

/** Wording of the side panel, its phone bar and drawer. */
export const navMessages = {
  home: 'Innovo Submittals, home',
  collapse: 'Collapse navigation',
  expand: 'Expand navigation',
  openMenu: 'Open menu',
  /** Phone bar button that opens the command palette (Ctrl/⌘ K on a keyboard). */
  search: 'Search and jump',
  menuTitle: 'Menu',
  closeMenu: 'Close menu',
  themeToDark: 'Switch to dark theme',
  themeToLight: 'Switch to light theme',
} as const;

/** Wording of the scope bar: the one place Project and Log are chosen (ADR-0026). */
export const scopeMessages = {
  label: 'Project and log',
  allProjects: 'All projects',
  search: 'Search',
} as const;

export const ROLE_LABELS = {
  ADMIN: 'Administrator',
  TECHNICAL_MANAGER: 'Technical Manager',
  ENGINEER: 'Engineer',
  VIEWER: 'Viewer',
} as const;
