/** What deleting a project removes from submittals: every stored row (all revisions, legacy history) and its app data. */
export interface SubmittalsProjectCounts {
  readonly submittals: number;
  readonly comments: number;
  readonly corrections: number;
  readonly attachments: number;
}

/**
 * Submittals' part of the admin project delete (`project-admin` orchestrates; public through index.ts). Runs inside
 * the caller's purge transaction (corrections are deletable only there). Returns the storage keys of the attachment
 * bytes, which the caller removes after the commit.
 */
export abstract class SubmittalsProjectPurge {
  abstract countsOf(projectId: string): Promise<SubmittalsProjectCounts>;
  abstract purge(projectId: string): Promise<{ readonly storageKeys: readonly string[] }>;
}
