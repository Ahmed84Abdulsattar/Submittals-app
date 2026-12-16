/** Every route of the web app (docs/04 screen list) with the file-name stem used for screenshots. */
export const ROUTES = [
  { path: '/', name: 'dashboard' },
  { path: '/projects/i128', name: 'project-dashboard' },
  { path: '/progress', name: 'progress' },
  { path: '/look-ahead', name: 'look-ahead' },
  { path: '/updates', name: 'updates' },
  { path: '/month-end', name: 'month-end' },
  { path: '/submittals', name: 'submittals' },
  { path: '/submittals/corrections', name: 'corrections' },
  { path: '/import', name: 'import' },
  { path: '/import/files', name: 'files' },
  { path: '/import/review', name: 'rows-to-review' },
  { path: '/projects', name: 'projects' },
  { path: '/issues', name: 'issues' },
  { path: '/lessons', name: 'lessons' },
  { path: '/ideas', name: 'ideas' },
  { path: '/packages', name: 'packages' },
  { path: '/subcontractors', name: 'subcontractors' },
  // D42: a subcontractor's page (seeded firm on the Shop Drawing logs of i128 and i125).
  { path: '/subcontractors/alnasrcontracting', name: 'subcontractor' },
  { path: '/users', name: 'users' },
] as const;

/** Pages that are reachable without a session. */
export const PUBLIC_ROUTES = [{ path: '/login', name: 'login' }] as const;
