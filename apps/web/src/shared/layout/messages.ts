/** Shell wording for the demo-mode (mock API) failure banner (ADR-0004). */
export const mockUnavailableMessages = {
  title: 'Demo mode could not start',
  INSECURE_CONTEXT: 'Demo mode needs HTTPS or localhost. Open the app at https://… or http://localhost:3000.',
  NO_SERVICE_WORKER:
    'This browser does not support service workers, which demo mode needs. Use a current version of Edge, Chrome or Firefox.',
  START_FAILED:
    'The demo data service could not be started. Reload the page; if it keeps failing, clear this site’s data in the browser and try again.',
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

export const ROLE_LABELS = {
  ADMIN: 'Administrator',
  TECHNICAL_MANAGER: 'Technical Manager',
  ENGINEER: 'Engineer',
  VIEWER: 'Viewer',
} as const;
