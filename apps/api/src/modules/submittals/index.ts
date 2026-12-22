/**
 * Public API of `submittals`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 *
 * `SubmittalLog` (inject it; import `SubmittalsModule`) is the write side `importing` calls during a sync, inside the
 * sync's transaction (docs/02 section 3): `loadRows` -> plan -> `applySync` (upsert on the ADR-0007 section 7 key, soft
 * removal, Technical Manager correction reconciliation, computed columns);
 * `retireLegacyRows` for a confirmed LEGACY_SWITCH (ADR-0011), `lastRetiredLegacy` / `restoreLegacyRows` to undo one (A4). Corrections and comments are used through HTTP only.
 */
export { SubmittalsModule } from './submittals.module';
export { SubmittalLog } from './application/submittal-log';
export { SubmittalReports } from './application/portfolio-queries';
/** The register as Excel sheets, also the register part of a closed month's export. */
export { dayCell, registerSheets } from './application/register-sheets';
/** The title and lines above an exported table (project, log, period, filters, export and Excel times), shared by every export. */
export { LOG_NAMES, exportMeta, type ExportMetaInput, type ExportedProject } from './application/export-meta';
export type {
  ApplySyncInput,
  ApplySyncResult,
  LoadedLogRow,
} from './application/sync-log';
export type { RaisedConflict } from './application/reconcile-corrections';
export type { RetiredSet, SyncScope } from './application/ports';
export type { FileRecord } from './domain/sync-plan';
/** Submittals' part of the admin project delete (`project-admin`): rows, corrections, comments, attachment records. */
export { SubmittalsProjectPurge, type SubmittalsProjectCounts } from './application/project-purge';
/** The register index of ADR-0029 built for the stale (or every) log: the operations CLI after a deploy (register-index-cli.ts). */
export { RebuildRegisterIndex, type RegisterIndexRebuild } from './application/rebuild-register-index';
/** Sent once when the worker starts (ADR-0029 section 2): builds every stale register index. */
export { RegisterIndexScanJob } from './application/jobs';
/** A submittal by its Ref., for modules that point to one (`issues`, ADR-0017 A2). */
export { SubmittalLookup, type FoundSubmittal } from './application/submittal-lookup';
/** D5: a request's dimension filters as the domain's KpiFilter, the same for the register and the figures (reporting). */
export { kpiFilterOfRequest } from './application/criteria';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { SUBMITTALS_PROBLEMS } from './http/submittals-problems';
/** Records every produced export (`export.created`): the register and corrections exports here, the month-end ones in reporting. */
export { ExportAudit, exportCreated, type ExportFact, type ExportKind } from './application/export-audit';
