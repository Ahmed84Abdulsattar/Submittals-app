/**
 * The one place that remembers which project the tab works on: `?project=<id>` wins and is remembered for the tab (by the
 * shell, once it is known to be a project the user can see), so links without it keep the chosen project. Browser only;
 * callers on the server render use no choice.
 */
const STORED_KEY = 'innovo.project';
export const PROJECT_PARAM = 'project';
/** Where the side panel keeps the project and log in view for this tab (shared/layout/nav-scope.ts, ADR-0026). */
export const SCOPE_KEY = 'innovo.scope';

/** The chosen project id from the URL, else the one remembered for this tab, else null. */
export function readProjectChoice(): string | null {
  return new URLSearchParams(window.location.search).get(PROJECT_PARAM) ?? readStoredProject();
}

/** The project remembered for this tab, whatever the URL says. */
export function readStoredProject(): string | null {
  return window.sessionStorage.getItem(STORED_KEY);
}

export function writeProjectChoice(projectId: string): void {
  window.sessionStorage.setItem(STORED_KEY, projectId);
}

/** Forgets the choice (call on logout, so the next user starts on their first project). */
export function clearProjectChoice(): void {
  window.sessionStorage.removeItem(STORED_KEY);
  window.sessionStorage.removeItem(SCOPE_KEY);
}

/** The chosen id if it is one of the known ids, otherwise the first known id (an unknown or forgotten project never errors). */
export function resolveProjectChoice(ids: readonly string[], chosen: string | null): string | null {
  return chosen !== null && ids.includes(chosen) ? chosen : (ids[0] ?? null);
}
