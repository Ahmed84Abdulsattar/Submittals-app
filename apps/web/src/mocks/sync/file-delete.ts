import type { FileActionPreview } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import type { StoredFile } from '../stored';
import {
  archived,
  emptyLog,
  nothing,
  statusOfTarget,
  toWillUse,
  type FileTarget,
} from './file-targets';
import { applyUndo, planUndo, type UndoOk } from './file-undo';
import { backText } from './old-format';

/**
 * Delete of one file (D32): the file and its submittals go for good, with the app comments, corrections and attachments
 * on those submittals. When the file is In use, the previous file is used again first (the undo of its run).
 */

/** The submittals (row ids) that no longer exist after the delete. */
async function goneSubmittals(
  ctx: HandlerContext,
  t: FileTarget,
  undo: UndoOk | null,
): Promise<Set<string>> {
  const rows = await ctx.db.all(t.pf.project.id, 'rows');
  if (undo === null) return new Set(rows.filter((r) => r.fileId === t.file.id).map((r) => r.id));
  const lt = t.file.logType;
  const present = new Set(t.pf.files.filter((f) => f.id !== t.file.id).map((f) => f.id));
  const back = new Set(
    undo.snapshot.rows
      .filter((r) => r.data.logType === lt && present.has(r.fileId))
      .map((r) => r.id),
  );
  return new Set(rows.filter((r) => r.data.logType === lt && !back.has(r.id)).map((r) => r.id));
}

interface Dependents {
  readonly comments: number;
  readonly corrections: number;
  readonly attachments: number;
}

/** Comments, corrections and attachments that go: on a gone submittal, or (In use) corrections the undo drops. */
async function dependentsOf(
  ctx: HandlerContext,
  t: FileTarget,
  gone: ReadonlySet<string>,
  undo: UndoOk | null,
): Promise<Dependents> {
  const id = t.pf.project.id;
  const kept = new Set(undo?.snapshot.corrections.map((c) => c.id) ?? []);
  const dropped = (await ctx.db.all(id, 'corrections')).filter(
    (c) =>
      gone.has(c.submittalId) || (undo !== null && c.logType === t.file.logType && !kept.has(c.id)),
  );
  const on = (x: { submittalId: string }): boolean => gone.has(x.submittalId);
  return {
    comments: (await ctx.db.all(id, 'comments')).filter(on).length,
    corrections: dropped.length,
    attachments: (await ctx.db.all(id, 'attachments')).filter(on).length,
  };
}

function deletePreview(
  affected: number,
  dependents: Dependents,
  restored: StoredFile | null,
  after: string,
  inUse: boolean,
): FileActionPreview {
  return {
    action: 'DELETE',
    allowed: true,
    reason: null,
    consequence: `The file and its ${affected} submittals will be deleted for good.${after}`,
    willUse: toWillUse(restored),
    logBecomesEmpty: inUse && restored === null,
    submittalsAffected: affected,
    commentsAffected: dependents.comments,
    correctionsAffected: dependents.corrections,
    attachmentsAffected: dependents.attachments,
    permanent: true,
  };
}

export async function previewDelete(
  ctx: HandlerContext,
  t: FileTarget,
): Promise<FileActionPreview> {
  if (statusOfTarget(t) === 'IN_USE') {
    // Only the file in use changes the archived project's data; any other file can still be deleted.
    const frozen = archived(t);
    if (frozen !== null) return nothing('DELETE', frozen);
    const plan = await planUndo(ctx, t);
    if ('reason' in plan) return nothing('DELETE', plan.reason);
    const { restored, oldFormat, affected } = plan.ok;
    const gone = await goneSubmittals(ctx, t, plan.ok);
    const after = restored === null ? emptyLog(t) : backText(t.file, restored, oldFormat);
    const dependents = await dependentsOf(ctx, t, gone, plan.ok);
    return deletePreview(affected, dependents, restored, ` ${after}`, true);
  }
  const rows = await ctx.db.all(t.pf.project.id, 'rows');
  const affected = rows.filter((r) => r.fileId === t.file.id && r.removedAt === null).length;
  const dependents = await dependentsOf(ctx, t, await goneSubmittals(ctx, t, null), null);
  return deletePreview(affected, dependents, null, '', false);
}

/** Removes the file, what it left behind, and (when it was waiting) closes its run. */
async function removeFile(ctx: HandlerContext, t: FileTarget): Promise<void> {
  const id = t.pf.project.id;
  const fileId = t.file.id;
  const notThis = (x: { fileId: string }): boolean => x.fileId !== fileId;
  await ctx.db.save(
    id,
    'files',
    (await ctx.db.all(id, 'files')).filter((f) => f.id !== fileId),
  );
  await ctx.db.save(id, 'rows', (await ctx.db.all(id, 'rows')).filter(notThis));
  await ctx.db.save(id, 'skipped', (await ctx.db.all(id, 'skipped')).filter(notThis));
  await ctx.db.save(id, 'warnings', (await ctx.db.all(id, 'warnings')).filter(notThis));
  await ctx.db.save(id, 'reviewRows', (await ctx.db.all(id, 'reviewRows')).filter(notThis));
  const runs = await ctx.db.all(id, 'runs');
  await ctx.db.save(
    id,
    'runs',
    runs.map((r) =>
      r.fileId === fileId && r.status === 'NEEDS_CONFIRMATION'
        ? { ...r, status: 'DISCARDED' as const }
        : r,
    ),
  );
  await ctx.db.deleteBlob(`file:${fileId}`);
}

/** Drops the comments, corrections and attachments (with their bytes) of the submittals that went. */
async function removeDependents(
  ctx: HandlerContext,
  projectId: string,
  gone: ReadonlySet<string>,
): Promise<void> {
  const keep = (x: { submittalId: string }): boolean => !gone.has(x.submittalId);
  const attachments = await ctx.db.all(projectId, 'attachments');
  await ctx.db.save(projectId, 'attachments', attachments.filter(keep));
  for (const a of attachments.filter((x) => !keep(x)))
    await ctx.db.deleteBlob(`attachment:${a.id}`);
  await ctx.db.save(projectId, 'comments', (await ctx.db.all(projectId, 'comments')).filter(keep));
  const corrections = await ctx.db.all(projectId, 'corrections');
  await ctx.db.save(projectId, 'corrections', corrections.filter(keep));
}

/** Deletes the file; the caller has checked the preview allows it. */
export async function deleteFile(ctx: HandlerContext, t: FileTarget): Promise<void> {
  const plan = statusOfTarget(t) === 'IN_USE' ? await planUndo(ctx, t) : null;
  const undo = plan !== null && 'ok' in plan ? plan.ok : null;
  const gone = await goneSubmittals(ctx, t, undo);
  if (undo !== null) await applyUndo(ctx, t, undo);
  await removeFile(ctx, t);
  await removeDependents(ctx, t.pf.project.id, gone);
}
