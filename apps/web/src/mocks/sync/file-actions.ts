import type { FileAction, FileActionPreview, FileActionResult, SyncRun } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { loadProjectFiles, runOf, summaryOf } from '../model/files';
import { loadProjectData } from '../model/project-data';
import { promote } from '../model/review';
import { MockProblem } from '../problem';
import type { StoredFile } from '../stored';
import { applyUndo, planUndo, previewUndo } from './file-undo';
import { refuseArchived } from './archived';
import { deleteFile, previewDelete } from './file-delete';
import {
  archived,
  NO_DEPENDENTS,
  nothing,
  statusOfTarget,
  toWillUse,
  type FileTarget,
  type Plan,
} from './file-targets';
import { asideText, oldFormatIn, type OldFormatCounts } from './old-format';
import type { ParsedFile } from './parsed-file';
import { parseUnified } from './parse';
import { planFile, type SyncPlan } from './plan-file';
import { commitRun, liveLegacy, unifiedRows } from './service';
import { loadUndoSnapshot, putUndoSnapshot } from './undo';

/** Use again and delete for one uploaded file, and the entry points of all three actions (D32). Each has a preview. */

export { findFile, type FileTarget } from './file-targets';

// ------------------------------------------------------------------ use again

interface ReadOk {
  /** The old-format data in use now: this file puts it aside (again). */
  readonly oldFormat: OldFormatCounts;
  readonly parsed: ParsedFile;
  readonly plan: SyncPlan;
  readonly bytes: Uint8Array;
}

/** Reads the stored file again, with the admin's review decisions applied, and plans it against the project's rows. */
async function readAgain(ctx: HandlerContext, t: FileTarget): Promise<Plan<ReadOk>> {
  const { file } = t;
  if (file.source === 'LEGACY')
    return { reason: 'An old-format file cannot be used again here. Upload it again instead.' };
  const bytes = await ctx.db.blob(`file:${file.id}`);
  if (bytes === null) return { reason: 'The file itself is no longer kept. Upload it again.' };
  const read = parseUnified(bytes, {
    reportDate: ctx.today(),
    expectedProjectCode: t.pf.project.code,
    expectedLogType: file.logType,
  });
  if (read.rejection !== null) return { reason: read.rejection.message };
  const parsed = promote(read, await ctx.db.all(t.pf.project.id, 'reviewRows'));
  const rows = await ctx.db.all(t.pf.project.id, 'rows');
  const plan = planFile(parsed, unifiedRows(rows, file.logType), liveLegacy(rows, file.logType));
  return { ok: { parsed, plan, bytes, oldFormat: oldFormatIn(rows, file.logType) } };
}

interface ReuseOk extends ReadOk {
  readonly current: StoredFile | undefined;
}

async function planReuse(ctx: HandlerContext, t: FileTarget): Promise<Plan<ReuseOk>> {
  const status = statusOfTarget(t);
  if (status !== 'REPLACED' && status !== 'UNDONE')
    return { reason: 'Only a replaced or undone file can be used again.' };
  const frozen = archived(t);
  if (frozen !== null) return { reason: frozen };
  const read = await readAgain(ctx, t);
  if ('reason' in read) return read;
  const inUse = (source: StoredFile['source']) =>
    t.pf.files.find(
      (f) => f.logType === t.file.logType && f.status === 'ACTIVE' && f.source === source,
    );
  const current = inUse('UNIFIED') ?? inUse('LEGACY');
  return { ok: { ...read.ok, current } };
}

function previewReuse(t: FileTarget, ok: ReuseOk): FileActionPreview {
  const n = ok.parsed.records.length;
  const replaced =
    ok.current === undefined
      ? ''
      : ok.current.source === 'LEGACY'
        ? asideText(ok.current, ok.oldFormat)
        : ` The file ${ok.current.fileName}, in use now, will be replaced.`;
  return {
    action: 'REUSE',
    allowed: true,
    reason: null,
    consequence: `This file will be used again and its ${n} submittals will come back.${replaced}`,
    willUse: toWillUse(t.file),
    logBecomesEmpty: false,
    submittalsAffected: n,
    ...NO_DEPENDENTS,
    permanent: false,
  };
}

async function applyRead(ctx: HandlerContext, t: FileTarget, ok: ReadOk): Promise<SyncRun> {
  const data = await loadProjectData(ctx.db, t.pf.project);
  return commitRun(ctx, {
    data,
    parsed: ok.parsed,
    plan: ok.plan,
    bytes: ok.bytes,
    fileName: t.file.fileName,
    runId: ctx.newId(),
    fileId: t.file.id,
    trigger: 'MANUAL',
    origin: t.file.origin,
    createdProject: false,
    // An undone switch left the old-format log in use: a current-template file puts it aside again (ADR-0011 A4).
    retireLegacy: true,
    replacesFileId: t.file.replacesFileId ?? null,
    uploadedBy: t.file.uploadedBy ?? null,
  });
}

/** After review decisions: the file that is In use is read again so accepted rows join the register and rejected ones leave. */
export async function reapplyFile(ctx: HandlerContext, t: FileTarget): Promise<void> {
  if (statusOfTarget(t) !== 'IN_USE' || t.file.source !== 'UNIFIED') return;
  const read = await readAgain(ctx, t);
  if ('reason' in read) return;
  const before = await loadUndoSnapshot(ctx, runOf(t.pf, t.file)?.id ?? '');
  const run = await applyRead(ctx, t, read.ok);
  if (before !== null) await putUndoSnapshot(ctx, run.id, before);
}

// ------------------------------------------------------------------ public

export async function previewAction(
  ctx: HandlerContext,
  t: FileTarget,
  action: FileAction,
): Promise<FileActionPreview> {
  if (action === 'DELETE') return previewDelete(ctx, t);
  if (action === 'UNDO') {
    const plan = await planUndo(ctx, t);
    return 'reason' in plan ? nothing(action, plan.reason) : previewUndo(t, plan.ok);
  }
  const plan = await planReuse(ctx, t);
  return 'reason' in plan ? nothing(action, plan.reason) : previewReuse(t, plan.ok);
}

async function summaryAfter(ctx: HandlerContext, projectId: string, fileId: string | null) {
  if (fileId === null) return null;
  const pf = await loadProjectFiles(ctx.db, await ctx.db.project(projectId));
  const file = pf.files.find((f) => f.id === fileId);
  return file === undefined ? null : summaryOf(pf, file);
}

async function apply(ctx: HandlerContext, t: FileTarget, action: FileAction): Promise<void> {
  if (action === 'REUSE') {
    const plan = await planReuse(ctx, t);
    if ('ok' in plan) await applyRead(ctx, t, plan.ok);
    return;
  }
  if (action === 'DELETE') return deleteFile(ctx, t);
  const plan = await planUndo(ctx, t);
  if ('ok' in plan) await applyUndo(ctx, t, plan.ok);
}

/** Does the action; 409 FILE_ACTION_NOT_ALLOWED (with the reason) when the preview says it is not allowed. */
export async function performAction(
  ctx: HandlerContext,
  t: FileTarget,
  action: FileAction,
): Promise<FileActionResult> {
  if (action !== 'DELETE' || statusOfTarget(t) === 'IN_USE') refuseArchived(t.pf.project);
  const preview = await previewAction(ctx, t, action);
  if (!preview.allowed)
    throw new MockProblem('FILE_ACTION_NOT_ALLOWED', preview.reason ?? 'Not possible.');
  await apply(ctx, t, action);
  const projectId = t.pf.project.id;
  return {
    action,
    file: await summaryAfter(ctx, projectId, action === 'DELETE' ? null : t.file.id),
    nowInUse: await summaryAfter(ctx, projectId, preview.willUse?.id ?? null),
  };
}
