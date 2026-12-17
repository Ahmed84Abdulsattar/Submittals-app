import type { LegacyLogType, LogType, SyncRun } from '@innovo/contracts';
import type { WorkbookInput } from '@innovo/importer';
import { LEGACY_PROFILES, importLegacy, type LegacyImportResult } from '@innovo/importer';
import type { HandlerContext } from '../context';
import { loadProjectData, type ProjectData } from '../model/project-data';
import { MockProblem, conflict } from '../problem';
import type { StoredProject, StoredRow } from '../stored';
import type { ParsedFile } from './parsed-file';
import { planFile } from './plan-file';
import { hashBytes, makeFile, makeRun, ZERO_COUNTS } from './records';
import { saveRun } from './persist';
import type { CommitArgs } from './commit-args';
import { finishRun, type SyncOutcome } from './service';

/** The sync service's view of a legacy import result (registered profile or generic mapping). */
export function parsedFromLegacy(
  result: LegacyImportResult,
  sheet: string,
  logType: LogType,
): ParsedFile {
  return {
    source: 'LEGACY',
    logType: result.profile?.logType ?? logType,
    profileId: result.profile?.id ?? null,
    templateVersion: null,
    sheet,
    project: null,
    records: result.records,
    skipped: result.skipped,
    review: result.review,
    warnings: result.warnings,
    fileWarnings: result.fileWarnings,
    rejection: result.rejection,
    lists: null,
    fileLastSaved: null,
    dashboard: null,
    normalisedStatuses: 0,
    mepExcluded: result.summary.mepExcluded,
  };
}

/** Reads an old-format log with the legacy profile the admin chose (ADR-0011), in the shape the sync service applies. */
export function parseLegacy(
  input: WorkbookInput,
  profileId: string,
  sourceFileId: string,
): ParsedFile {
  const result = importLegacy(input, { profileId, sourceFileId });
  const profile = LEGACY_PROFILES.find((p) => p.id === result.profile?.id);
  return parsedFromLegacy(result, profile?.sheet ?? '', profile?.logType ?? 'SD');
}

export interface LegacyRequest {
  readonly fileName: string;
  readonly bytes: Uint8Array;
  /** No old-format As Built log exists (D41). */
  readonly logType: LegacyLogType;
  /** The registered profile; the generic import (no profile) uses `LegacyGenericRequest`. */
  readonly profileId: string;
  readonly replacesFileId: string | null;
  readonly dryRun: boolean;
  /** Who uploads (shown in the Files table); absent = unknown. */
  readonly uploadedBy?: { readonly id: string; readonly name: string } | null;
}

/** Once a project + log has switched to the unified file, legacy uploads are refused (ADR-0011). */
export function hasSwitched(rows: readonly StoredRow[], logType: LogType): boolean {
  return rows.some((r) => r.data.logType === logType && r.data.source === 'UNIFIED');
}

export function legacyRows(
  rows: readonly StoredRow[],
  logType: LogType,
  fileId: string | null,
): StoredRow[] {
  return rows.filter(
    (r) => r.data.logType === logType && r.data.source === 'LEGACY' && r.fileId === fileId,
  );
}

export async function rejectedLegacy(
  ctx: HandlerContext,
  project: StoredProject,
  req: LegacyRequest,
  parsed: ParsedFile,
): Promise<SyncOutcome> {
  const nowIso = ctx.nowIso();
  const fileId = ctx.newId();
  const file = makeFile(parsed, {
    id: fileId,
    projectId: project.id,
    fileName: req.fileName,
    hash: hashBytes(req.bytes),
    origin: 'LEGACY_UPLOAD',
    status: 'REJECTED',
    runId: ctx.newId(),
    nowIso,
    uploadedBy: req.uploadedBy ?? null,
  });
  const run: SyncRun = makeRun(parsed, {
    id: file.lastSyncRunId ?? fileId,
    trigger: 'UPLOAD',
    file,
    dryRun: req.dryRun,
    status: 'REJECTED',
    counts: ZERO_COUNTS,
    holds: [],
    createdProject: false,
    nowIso,
  });
  if (!req.dryRun) await saveRun(ctx.db, project.id, { files: [file], run });
  return { run, reused: false, rejection: parsed.rejection };
}

/** Refuses a switched log and a wrong log type; a file of another project's profile becomes a rejection. */
function checkedLegacyFile(
  data: ProjectData,
  project: StoredProject,
  req: LegacyRequest,
  fileId: string,
): ParsedFile {
  if (hasSwitched(data.rows, req.logType)) {
    throw conflict(
      'This project has switched to the unified file for this log; legacy uploads are closed.',
      'LEGACY_UPLOAD_REFUSED',
    );
  }
  const parsed = parseLegacy(req.bytes, req.profileId, fileId);
  if (parsed.rejection === null && parsed.logType !== req.logType) {
    throw new MockProblem(
      'VALIDATION_FAILED',
      `The profile reads ${parsed.logType} logs, not ${req.logType}.`,
      [{ path: 'logType', message: 'Does not match the profile.' }],
    );
  }
  const profile = LEGACY_PROFILES.find((p) => p.id === req.profileId);
  if (profile === undefined || profile.project.toLowerCase() === project.code.toLowerCase()) {
    return parsed;
  }
  const message = `Profile ${profile.id} belongs to project ${profile.project}, not ${project.code}.`;
  return { ...parsed, rejection: { code: 'PROJECT_CODE_MISMATCH', message } };
}

/**
 * POST /projects/{id}/legacy-files (admin): imports an old-format log through the chosen legacy profile. All revisions,
 * MEP excluded, Shop Drawing rows combined per Ref. + Rev., overdue calculated. Refused (409 LEGACY_UPLOAD_REFUSED)
 * once the project's log has switched to the unified file.
 */
export async function syncLegacyFile(
  ctx: HandlerContext,
  project: StoredProject,
  req: LegacyRequest,
): Promise<SyncOutcome> {
  const data = await loadProjectData(ctx.db, project);
  const fileId = ctx.newId();
  const parsed = checkedLegacyFile(data, project, req, fileId);
  if (parsed.rejection !== null) return rejectedLegacy(ctx, project, req, parsed);
  return commitLegacy(ctx, data, parsed, req, fileId);
}

/** Plans and applies a parsed legacy file (the tail shared by registered profiles and generic mappings). */
export async function commitLegacy(
  ctx: HandlerContext,
  data: ProjectData,
  parsed: ParsedFile,
  req: LegacyRequest,
  fileId: string,
): Promise<SyncOutcome> {
  const plan = planFile(parsed, legacyRows(data.rows, req.logType, req.replacesFileId), 0);
  const args: CommitArgs = {
    data,
    parsed,
    plan,
    bytes: req.bytes,
    fileName: req.fileName,
    runId: ctx.newId(),
    fileId,
    trigger: 'UPLOAD',
    origin: 'LEGACY_UPLOAD',
    createdProject: false,
    retireLegacy: false,
    replacesFileId: req.replacesFileId,
    uploadedBy: req.uploadedBy ?? null,
  };
  return finishRun(ctx, req.dryRun, args);
}
