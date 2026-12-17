import type { LogType, SourceFileRef, SyncRun } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { notFound } from '../problem';
import { loadProjectData, type ProjectData } from '../model/project-data';
import type { StoredFile, StoredProject, StoredRow, StoredUser } from '../stored';
import { promote, storedReviewRows } from '../model/review';
import { applyPlan, type ApplyInput } from './apply';
import { changesOf } from './history';
import { refuseArchived } from './archived';
import { envOf, type CommitArgs } from './commit-args';
import { reportOnly } from './report-only';
import type { ParsedFile } from './parsed-file';
import { parseUnified } from './parse';
import { saveRun } from './persist';
import { saveUndoSnapshot } from './undo';
import { planFile } from './plan-file';
import { checkUploadAccess } from './upload-access';
import {
  ZERO_COUNTS,
  hashBytes,
  makeFile,
  makeRun,
  patchedProject,
  pendingProject,
  skippedRowsOf,
} from './records';

export interface SyncRequest {
  /** Target project; null = find it from the file's Project Code (C4), or create it PENDING. */
  readonly projectId: string | null;
  readonly fileName: string;
  readonly bytes: Uint8Array;
  readonly logType: LogType | null;
  readonly dryRun: boolean;
  readonly trigger: SyncRun['trigger'];
  readonly origin: SourceFileRef['origin'];
  /** Apply even when the same file was applied before (a manual re-sync reports "unchanged" rows). */
  readonly forceRun: boolean;
  /** Who uploads; undefined = the system (the scheduled SharePoint sync, the seed). Visibility is checked for users. */
  readonly user?: StoredUser;
  /** One-step import created `projectId` just now: the run reports `createdProject`. */
  readonly createdProject?: boolean;
}

export interface SyncOutcome {
  readonly run: SyncRun;
  /** The same file bytes were applied before: the previous run is returned, nothing changes. */
  readonly reused: boolean;
  readonly rejection: { readonly code: string; readonly message: string } | null;
}

const slug = (code: string): string =>
  code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

const findByCode = (
  projects: readonly StoredProject[],
  code: string | null | undefined,
): StoredProject | null =>
  code == null ? null : (projects.find((p) => p.code.toLowerCase() === code.toLowerCase()) ?? null);

/** Rows a unified file replaces: the unified rows of its log. */
export const unifiedRows = (rows: readonly StoredRow[], logType: LogType): StoredRow[] =>
  rows.filter((r) => r.data.logType === logType && r.data.source === 'UNIFIED');

export const liveLegacy = (rows: readonly StoredRow[], logType: LogType): number =>
  rows.filter(
    (r) =>
      r.data.logType === logType &&
      r.data.source === 'LEGACY' &&
      !r.data.retired &&
      r.removedAt === null,
  ).length;

async function rejected(
  ctx: HandlerContext,
  req: SyncRequest,
  parsed: ParsedFile,
  project: StoredProject | null,
) {
  const nowIso = ctx.nowIso();
  const file = makeFile(parsed, {
    id: ctx.newId(),
    projectId: project?.id ?? null,
    fileName: req.fileName,
    hash: hashBytes(req.bytes),
    origin: req.origin,
    status: 'REJECTED',
    runId: ctx.newId(),
    nowIso,
    uploadedBy: req.user === undefined ? null : { id: req.user.id, name: req.user.name },
  });
  const run = makeRun(parsed, {
    id: file.lastSyncRunId ?? ctx.newId(),
    trigger: req.trigger,
    file,
    dryRun: req.dryRun,
    status: 'REJECTED',
    counts: ZERO_COUNTS,
    holds: [],
    createdProject: false,
    nowIso,
  });
  if (project !== null && !req.dryRun) await saveRun(ctx.db, project.id, { files: [file], run });
  return { run, reused: false, rejection: parsed.rejection };
}

/** The previous run of the same file bytes, when that file is still the project's active file of its log. */
async function reusableRun(
  ctx: HandlerContext,
  data: ProjectData,
  parsed: ParsedFile,
  hash: string,
) {
  const file = data.files.find(
    (f) =>
      f.contentHash === hash &&
      f.logType === parsed.logType &&
      f.source === 'UNIFIED' &&
      f.status === 'ACTIVE',
  );
  if (file === undefined) return null;
  return (
    (await ctx.db.all(data.project.id, 'runs')).find((r) => r.id === file.lastSyncRunId) ?? null
  );
}

const superseded = (f: StoredFile): StoredFile => ({ ...f, status: 'SUPERSEDED' });

/** Files this run takes over: the previous unified file of the log, a replaced legacy file, retired legacy files. */
function filesLeavingService(
  files: readonly StoredFile[],
  parsed: ParsedFile,
  file: StoredFile,
  args: CommitArgs,
): StoredFile[] {
  const sameLog = files.filter((f) => f.logType === parsed.logType);
  const previous =
    parsed.source === 'UNIFIED'
      ? sameLog.filter((f) => f.status === 'ACTIVE' && f.source === 'UNIFIED' && f.id !== file.id)
      : [];
  const replaced = files.filter((f) => f.id === args.replacesFileId);
  const legacy = args.retireLegacy ? sameLog.filter((f) => f.source === 'LEGACY' && f.status === 'ACTIVE') : [];
  return [...previous, ...legacy, ...replaced].map(superseded);
}

function committedFile(args: CommitArgs, nowIso: string): StoredFile {
  // A confirmed held file keeps who uploaded it and when it first arrived.
  const held = args.data.files.find((f) => f.id === args.fileId);
  return makeFile(args.parsed, {
    id: args.fileId,
    projectId: args.data.project.id,
    fileName: args.fileName,
    hash: hashBytes(args.bytes),
    origin: args.origin,
    status: 'ACTIVE',
    runId: args.runId,
    nowIso,
    replacesFileId: args.replacesFileId ?? null,
    uploadedBy: held?.uploadedBy ?? args.uploadedBy ?? null,
    ...(held?.uploadedAt === undefined ? {} : { uploadedAt: held.uploadedAt }),
  });
}

/** Applies a plan: rows, corrections, files, project and the run, in one go. Used by uploads and by confirmations. */
export async function commitRun(ctx: HandlerContext, args: CommitArgs): Promise<SyncRun> {
  const { data, parsed, plan } = args;
  refuseArchived(data.project);
  const nowIso = ctx.nowIso();
  const { retireLegacy } = args;
  const { rows, corrections } = data;
  const input: ApplyInput = { env: envOf(ctx, args, nowIso), parsed, plan, rows, corrections, retireLegacy };
  const result = applyPlan(input);
  const file = committedFile(args, nowIso);
  const clean = result.counts.warnings === 0 && result.counts.skipped === 0;
  const run = makeRun(parsed, {
    id: args.runId,
    trigger: args.trigger,
    file,
    dryRun: false,
    status: clean ? 'SUCCEEDED' : 'SUCCEEDED_WITH_WARNINGS',
    counts: result.counts,
    holds: [],
    createdProject: args.createdProject,
    nowIso,
  });
  const files = [...filesLeavingService(data.files, parsed, file, args), file];
  await ctx.db.putBlob(`file:${file.id}`, args.bytes);
  await saveUndoSnapshot(ctx, args);
  await saveRun(ctx.db, data.project.id, {
    project: patchedProject(data.project, parsed, nowIso),
    files,
    run,
    skipped: skippedRowsOf(parsed, run.id, file.id),
    reviewRows: storedReviewRows(parsed, file.id, await ctx.db.all(data.project.id, 'reviewRows')),
    warnings: result.warnings,
    rows: result.rows,
    corrections: result.corrections,
    changes: changesOf(input, args.fileName),
  });
  return run;
}

async function accepted(
  ctx: HandlerContext,
  req: SyncRequest,
  parsed: ParsedFile,
  known: StoredProject | null,
): Promise<SyncOutcome> {
  const created = known === null;
  const project = known ?? pendingProject(slug(parsed.project?.code ?? 'project'), parsed);
  const data = created
    ? { project, rows: [], corrections: [], files: [] }
    : await loadProjectData(ctx.db, project);
  if (!req.dryRun) refuseArchived(project);
  const hash = hashBytes(req.bytes);
  const reuse =
    req.dryRun || req.forceRun || created ? null : await reusableRun(ctx, data, parsed, hash);
  if (reuse !== null) return { run: reuse, reused: true, rejection: null };
  const plan = planFile(
    parsed,
    unifiedRows(data.rows, parsed.logType),
    liveLegacy(data.rows, parsed.logType),
  );
  const args: CommitArgs = {
    data,
    parsed,
    plan,
    bytes: req.bytes,
    fileName: req.fileName,
    runId: ctx.newId(),
    fileId: ctx.newId(),
    trigger: req.trigger,
    origin: req.origin,
    createdProject: created || req.createdProject === true,
    retireLegacy: false,
    uploadedBy: req.user === undefined ? null : { id: req.user.id, name: req.user.name },
  };
  return finishRun(ctx, req.dryRun, args);
}

/** Dry run: report only. Held run: wait for a user decision. Otherwise apply. */
export async function finishRun(
  ctx: HandlerContext,
  dryRun: boolean,
  args: CommitArgs,
): Promise<SyncOutcome> {
  if (dryRun)
    return { run: await reportOnly(ctx, dryRun, args, 'DRY_RUN'), reused: false, rejection: null };
  refuseArchived(args.data.project);
  if (args.plan.holds.length > 0) {
    return {
      run: await reportOnly(ctx, dryRun, args, 'NEEDS_CONFIRMATION'),
      reused: false,
      rejection: null,
    };
  }
  return { run: await commitRun(ctx, args), reused: false, rejection: null };
}

/**
 * Reads a unified log file and applies it to its project (docs/data/import-mapping.md, ADR-0007/0008): parse with the
 * importer, diff against the stored rows, hold risky runs, otherwise upsert, soft-remove and reconcile corrections.
 * A rejected file changes nothing; the last good data stays live.
 */
export async function syncUnifiedFile(ctx: HandlerContext, req: SyncRequest): Promise<SyncOutcome> {
  const projects = await ctx.db.projects();
  const target =
    req.projectId === null ? null : (projects.find((p) => p.id === req.projectId) ?? null);
  if (req.projectId !== null && target === null) throw notFound(`Project "${req.projectId}"`);
  const parsed = parseUnified(req.bytes, {
    reportDate: ctx.today(),
    expectedProjectCode: target?.code ?? null,
    expectedLogType: req.logType,
  });
  const project = target ?? findByCode(projects, parsed.project?.code);
  checkUploadAccess(req.user, project, parsed);
  if (parsed.rejection !== null) return rejected(ctx, req, parsed, project);
  const prior = project === null ? [] : await ctx.db.all(project.id, 'reviewRows');
  return accepted(ctx, req, promote(parsed, prior), project);
}
