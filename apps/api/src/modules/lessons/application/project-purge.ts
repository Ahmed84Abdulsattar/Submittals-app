/**
 * Lessons' part of the admin project delete (`project-admin` orchestrates; public through index.ts). Lessons learned are
 * company-wide (D46, ADR-0017 B4): never deleted with a project, only their hidden project link is cleared. Runs inside
 * the caller's transaction; the FK's ON DELETE SET NULL is the backstop.
 */
export abstract class LessonsProjectPurge {
  abstract purge(projectId: string): Promise<void>;
}
