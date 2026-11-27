/** The project as the admin delete names it (audit entry, messages). */
export interface RemovableProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/**
 * Projects' part of the admin project delete (`project-admin` orchestrates; public through index.ts). Runs inside the
 * caller's transaction. Every other module removes its own data first; `purge` then removes the memberships, the
 * project's Lists and locations, the photo row and the project row.
 */
export abstract class ProjectRemoval {
  abstract find(projectId: string): Promise<RemovableProject | null>;
  /** Memberships that end (the user accounts stay). */
  abstract countsOf(projectId: string): Promise<{ readonly members: number }>;
  /** Returns the storage keys of the project photo (D43) for the caller to remove after the commit. */
  abstract purge(projectId: string): Promise<{ readonly storageKeys: string[] }>;
}
