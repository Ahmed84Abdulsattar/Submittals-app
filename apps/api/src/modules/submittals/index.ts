/**
 * Public API of `submittals`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 *
 * `SubmittalLog` (inject it; import `SubmittalsModule`) is the write side `importing` calls during a sync, inside the
 * sync's transaction (docs/02 section 3): `loadRows` -> plan -> `applySync` (upsert on the ADR-0007 section 7 key, soft
 * removal, Technical Manager correction reconciliation, computed columns) -> after the commit `announce`;
 * `retireLegacyRows` for a confirmed LEGACY_SWITCH (ADR-0011), `lastRetiredLegacy` / `restoreLegacyRows` to undo one (A4). Corrections and comments are used through HTTP only.
 */
export { SubmittalsModule } from './submittals.module';
export { SubmittalLog } from './application/submittal-log';
export { SubmittalReports } from './application/portfolio-queries';
/** The register as Excel sheets, also the register part of a closed month's export. */
export { registerSheets } from './application/register-sheets';
export type {
  ApplySyncInput,
  ApplySyncResult,
  LoadedLogRow,
} from './application/sync-log';
export type { RaisedConflict } from './application/reconcile-corrections';
export type { RetiredSet, SyncScope } from './application/ports';
export type { FileRecord } from './domain/sync-plan';
export {
  CorrectionApplied,
  CorrectionConflictRaised,
  type CorrectionAppliedPayload,
  type CorrectionConflictRaisedPayload,
} from './application/events';
/** Submittals' part of the admin project delete (`project-admin`): rows, corrections, comments, attachment records. */
export { SubmittalsProjectPurge, type SubmittalsProjectCounts } from './application/project-purge';
/** A submittal by its Ref., for modules that point to one (`issues`, ADR-0017 A2). */
export { SubmittalLookup, type FoundSubmittal } from './application/submittal-lookup';
