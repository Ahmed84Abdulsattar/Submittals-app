/**
 * Reporting's part of the admin project delete (`project-admin` orchestrates; public through index.ts): the frozen
 * month-end snapshots of the project, every version (ADR-0010). Runs inside the caller's purge transaction, the only
 * place the append-only snapshot tables accept a DELETE (migration 20261119110000_purge_guard).
 */
export abstract class ReportingProjectPurge {
  /** Closed months, every version. */
  abstract countsOf(projectId: string): Promise<{ readonly monthSnapshots: number }>;
  abstract purge(projectId: string): Promise<void>;
}
