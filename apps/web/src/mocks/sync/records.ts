import type { SkippedRow, SourceFileRef, SyncCounts, SyncHold, SyncRun } from '@innovo/contracts';
import { IsoDateTimeSchema } from '@innovo/contracts';
import type { DashboardFigures } from '@innovo/domain';
import { dashboardFiguresOf } from '@innovo/importer';
import { listsData, type StoredFile, type StoredProject } from '../stored';
import type { ParsedFile } from './parsed-file';

/** Builders for the records a sync leaves behind: the file, the run, the skipped rows and the project patch. */

export const ZERO_COUNTS: SyncCounts = {
  rows: 0,
  new: 0,
  changed: 0,
  unchanged: 0,
  removed: 0,
  warnings: 0,
  skipped: 0,
  correctionsResolved: 0,
  correctionsInConflict: 0,
  mepExcluded: 0,
  normalisedStatuses: 0,
  skippedByReason: {},
};

/** 32-bit FNV-1a over the bytes: enough to recognise "the same file again" in the mock. */
export function hashBytes(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return `${hash.toString(16).padStart(8, '0')}-${bytes.length}`;
}

/** The file's own last-saved time when it is a valid timestamp, else now. */
function savedAt(parsed: ParsedFile, nowIso: string): string {
  const candidate = parsed.fileLastSaved;
  return candidate !== null && IsoDateTimeSchema.safeParse(candidate).success ? candidate : nowIso;
}

/** ADR-0027, as the API: the file's own totals and the app's for the same rows, before corrections. */
function dashboardOf(parsed: ParsedFile, nowIso: string): DashboardFigures | null {
  const { dashboard, lists, rejection } = parsed;
  if (dashboard === null || lists === null || rejection !== null) return null;
  const rows = parsed.records.map((r) => r.data);
  return dashboardFiguresOf({ excel: dashboard, rows, lists, today: nowIso.slice(0, 10) });
}

export interface FileInput {
  readonly id: string;
  readonly projectId: string | null;
  readonly fileName: string;
  readonly hash: string;
  readonly origin: SourceFileRef['origin'];
  readonly status: SourceFileRef['status'];
  readonly runId: string;
  readonly nowIso: string;
  readonly replacesFileId?: string | null;
  readonly uploadedBy?: { readonly id: string; readonly name: string } | null;
  /** Keeps the time the file first arrived when a held file is confirmed. */
  readonly uploadedAt?: string;
}

export function makeFile(parsed: ParsedFile, input: FileInput): StoredFile {
  return {
    id: input.id,
    projectId: input.projectId,
    logType: parsed.logType,
    source: parsed.source,
    origin: input.origin,
    sharepointItemId: null,
    eTag: input.hash,
    path:
      input.origin === 'SHAREPOINT' ? `/Submittals/${input.fileName}` : `Uploads/${input.fileName}`,
    fileName: input.fileName,
    lastModified: savedAt(parsed, input.nowIso),
    templateVersion: parsed.templateVersion,
    profileId: parsed.profileId,
    status: input.status,
    lastSyncRunId: input.runId,
    contentHash: input.hash,
    replacesFileId: input.replacesFileId ?? null,
    uploadedBy: input.uploadedBy ?? null,
    uploadedAt: input.uploadedAt ?? input.nowIso,
    dashboardFigures: dashboardOf(parsed, input.nowIso),
  };
}

export interface RunInput {
  readonly id: string;
  readonly trigger: SyncRun['trigger'];
  readonly file: StoredFile;
  readonly dryRun: boolean;
  readonly status: SyncRun['status'];
  readonly counts: SyncCounts;
  readonly holds: SyncHold[];
  readonly createdProject: boolean;
  readonly nowIso: string;
}

export function makeRun(parsed: ParsedFile, input: RunInput): SyncRun {
  return {
    id: input.id,
    trigger: input.trigger,
    fileId: input.file.id,
    projectId: input.file.projectId,
    logType: parsed.logType,
    source: parsed.source,
    dryRun: input.dryRun,
    startedAt: input.nowIso,
    finishedAt: input.nowIso,
    status: input.status,
    counts: input.counts,
    rejectReason:
      parsed.rejection === null
        ? null
        : { code: parsed.rejection.code, message: parsed.rejection.message },
    holds: input.holds,
    fileWarnings: parsed.fileWarnings.map((w) => ({ code: w.code, message: w.message })),
    createdProject: input.createdProject,
  };
}

export function skippedRowsOf(parsed: ParsedFile, runId: string, fileId: string): SkippedRow[] {
  return parsed.skipped.map((s) => ({
    syncRunId: runId,
    fileId,
    sheet: parsed.sheet,
    row: Math.max(1, s.row),
    ref: s.ref,
    reason: s.reason,
    fields: [...s.fields],
  }));
}

/** The project after a unified file was applied: header cells, Lists and review days of the file. */
export function patchedProject(
  project: StoredProject,
  parsed: ParsedFile,
  nowIso: string,
): StoredProject {
  const header = parsed.project;
  const lists = parsed.lists;
  return {
    ...project,
    name: header?.name ?? project.name,
    client: header?.client ?? project.client,
    consultant: header?.consultant ?? project.consultant,
    mainContractor: header?.mainContractor ?? project.mainContractor,
    reviewDaysRev0: header?.reviewDays?.rev0 ?? project.reviewDaysRev0,
    reviewDaysResubmission: header?.reviewDays?.resubmission ?? project.reviewDaysResubmission,
    lists: parsed.source === 'UNIFIED' && lists !== null ? listsData(lists) : project.lists,
    lastSyncedAt: nowIso,
  };
}

/** A project created from an unknown Project Code: PENDING, admins only, no members yet (docs/05 section 10.7). */
export function pendingProject(id: string, parsed: ParsedFile): StoredProject {
  const header = parsed.project;
  const base = patchedProject(
    {
      id,
      code: header?.code ?? id,
      name: header?.name ?? id,
      client: null,
      consultant: null,
      mainContractor: null,
      status: 'PENDING',
      memberIds: [],
      reviewDaysRev0: 14,
      reviewDaysResubmission: 14,
      rejectionTarget: 0.1,
      lastSyncedAt: null,
      lists: parsed.lists === null ? EMPTY_LISTS : listsData(parsed.lists),
    },
    parsed,
    '',
  );
  return { ...base, lastSyncedAt: null };
}

export const EMPTY_LISTS: StoredProject['lists'] = {
  categories: [],
  materialItems: [],
  disciplines: [],
  locations: { location1: [], location2: [], location3: [] },
  statuses: [],
  latestSuperseded: [],
  yesNo: [],
  sustainability: [],
  levelCodes: [],
};
