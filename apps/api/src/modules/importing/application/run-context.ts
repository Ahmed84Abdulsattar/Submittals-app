import type { SyncRun } from '@innovo/contracts';
import type { DashboardFigures } from '@innovo/domain';
import { dashboardFiguresOf } from '@innovo/importer';
import type { ParsedFile } from './parse-file';
import type { FileOutcomeStatus } from '../domain/run-status';
import type { Actor, FileOrigin, FileWrite, ProjectRef, RunWrite } from './ports';

/** Where a SharePoint file version came from. */
export interface SharePointMeta {
  readonly itemId: string;
  readonly eTag: string;
  readonly path: string;
  /** ISO 8601 UTC: last-saved time reported by SharePoint. */
  readonly lastModifiedAt: string;
}

/** Everything one run needs after the file was read and the project found. Built by the use cases, used by RunApplier. */
export interface RunContext {
  readonly actor: Actor;
  readonly trigger: SyncRun['trigger'];
  readonly origin: FileOrigin;
  readonly dryRun: boolean;
  readonly fileId: string;
  readonly runId: string;
  readonly fileName: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  /** Reference of the kept copy (null for a dry run, which keeps nothing). */
  readonly storageKey: string | null;
  readonly sharepoint: SharePointMeta | null;
  readonly parsed: ParsedFile;
  /** Null: the Project Code is unknown; an ACTIVE project is created (not for a dry run). */
  readonly project: ProjectRef | null;
  /** A held legacy run that replaces an earlier legacy file. */
  readonly replacesFileId: string | null;
  readonly now: Date;
  /** The business day of `now` (`clock.today()`, BUSINESS_TIME_ZONE): the date the Dashboard-sheet comparison counts with. */
  readonly today: string;
  /** A user confirmed the held run: it is applied even though the plan still has holds. */
  readonly confirmed: boolean;
  /** A confirmed LEGACY_SWITCH hold: the legacy rows of this log are retired. */
  readonly retireLegacy: boolean;
  /** The run was already held before (confirmation): it keeps its start time. */
  readonly startedAt: Date;
  /** The project was created by this upload (also true when a held run is confirmed later). */
  readonly createdProject: boolean;
  /** The uploader's own Import (D30): holds other than LEGACY_SWITCH do not stop it. */
  readonly ownUpload: boolean;
  /** A manual trigger refuses to wait for a running sync (409 SYNC_IN_PROGRESS). */
  readonly failIfBusy: boolean;
  /** Who is recorded as the creator of the file and run. */
  readonly createdBy: string | null;
}

/** The persisted contract shape of a run write (also used for runs that are only reported). */
export function runView(w: RunWrite): SyncRun {
  return {
    id: w.id,
    trigger: w.trigger,
    fileId: w.fileId,
    projectId: w.projectId,
    logType: w.logType,
    source: w.source,
    dryRun: w.dryRun,
    startedAt: w.startedAt.toISOString(),
    finishedAt: w.finishedAt.toISOString(),
    status: w.status,
    counts: w.counts,
    rejectReason: w.rejectReason,
    holds: [...w.holds],
    fileWarnings: w.fileWarnings.map((f) => ({ code: f.code, message: f.message })),
    createdProject: w.createdProject,
  };
}

/** SharePoint's last-saved time, else the workbook's own, else now (whichever is a valid timestamp first). */
export function lastSavedOf(ctx: RunContext): Date {
  for (const candidate of [ctx.sharepoint?.lastModifiedAt, ctx.parsed.fileLastSaved]) {
    const date = candidate === undefined || candidate === null ? null : new Date(candidate);
    if (date !== null && !Number.isNaN(date.getTime())) return date;
  }
  return ctx.now;
}

/** ADR-0027: what the file says on its Dashboard sheet and what the app counts in the same rows, before corrections. */
function dashboardOf({ parsed, today }: RunContext): DashboardFigures | null {
  const { dashboard, lists, rejection } = parsed;
  if (dashboard === null || lists === null || rejection !== null) return null;
  return dashboardFiguresOf({ excel: dashboard, rows: parsed.records.map((r) => r.data), lists, today });
}

/** The source file record of this version; `project` is null for a refused SharePoint file that names none. */
export function fileWriteOf(ctx: RunContext, project: ProjectRef | null, status: FileOutcomeStatus): FileWrite {
  const { parsed, sharepoint } = ctx;
  return {
    id: ctx.fileId,
    projectId: project?.id ?? null,
    logType: parsed.logType,
    source: parsed.source,
    origin: ctx.origin,
    sharepointItemId: sharepoint?.itemId ?? null,
    eTag: sharepoint?.eTag ?? ctx.sha256,
    path: sharepoint?.path ?? `uploads/${ctx.fileName}`,
    fileName: ctx.fileName,
    lastModifiedAt: lastSavedOf(ctx),
    sizeBytes: ctx.sizeBytes,
    sha256: ctx.sha256,
    storageKey: ctx.storageKey,
    templateVersion: parsed.templateVersion,
    profileId: parsed.profileId,
    status,
    lastSyncRunId: ctx.runId,
    replacesFileId: ctx.replacesFileId,
    dashboardFigures: dashboardOf(ctx),
    createdBy: ctx.createdBy,
  };
}
