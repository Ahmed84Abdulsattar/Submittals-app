import type { FileActionPreview } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { runOf } from '../model/files';
import { loadProjectData } from '../model/project-data';
import type { StoredFile } from '../stored';
import {
  archived,
  emptyLog,
  NO_DEPENDENTS,
  statusOfTarget,
  toWillUse,
  type FileTarget,
  type Plan,
} from './file-targets';
import { APPLIED_RUN, dropUndoSnapshot, loadUndoSnapshot, type UndoSnapshot } from './undo';

export interface UndoOk {
  readonly snapshot: UndoSnapshot;
  readonly restored: StoredFile | null;
  readonly affected: number;
}

export async function planUndo(ctx: HandlerContext, t: FileTarget): Promise<Plan<UndoOk>> {
  const { file } = t;
  const run = runOf(t.pf, file);
  if (statusOfTarget(t) !== 'IN_USE')
    return { reason: 'Only the file that is in use can be undone.' };
  const frozen = archived(t);
  if (frozen !== null) return { reason: frozen };
  if (run === undefined || !APPLIED_RUN.includes(run.status))
    return { reason: 'Only an import that was applied can be undone.' };
  const snapshot = await loadUndoSnapshot(ctx, run.id);
  if (snapshot === null) return { reason: 'The data from before this import is no longer kept.' };
  const restored = snapshot.files.find(
    (f) =>
      f.logType === file.logType &&
      f.status === 'ACTIVE' &&
      f.source === file.source &&
      t.pf.files.some((x) => x.id === f.id),
  );
  const rows = await ctx.db.all(t.pf.project.id, 'rows');
  const affected = rows.filter(
    (r) => r.data.logType === file.logType && !r.data.retired && r.removedAt === null,
  ).length;
  return { ok: { snapshot, restored: restored ?? null, affected } };
}

export function previewUndo(t: FileTarget, ok: UndoOk): FileActionPreview {
  return {
    action: 'UNDO',
    allowed: true,
    reason: null,
    consequence:
      ok.restored === null
        ? emptyLog(t)
        : `The previous file ${ok.restored.fileName} will be used again.`,
    willUse: toWillUse(ok.restored),
    logBecomesEmpty: ok.restored === null,
    submittalsAffected: ok.affected,
    ...NO_DEPENDENTS,
    permanent: false,
  };
}

/** Puts one log back as it was before the file's run; the other log and the project's members stay as they are. */
export async function applyUndo(ctx: HandlerContext, t: FileTarget, ok: UndoOk): Promise<void> {
  const { project } = t.pf;
  const lt = t.file.logType;
  const before = ok.snapshot;
  const data = await loadProjectData(ctx.db, project);
  const known = new Set(before.files.map((f) => f.id));
  const present = new Set(data.files.map((f) => f.id));
  const kept = data.files
    .filter((f) => f.logType === lt && !known.has(f.id))
    .map((f): StoredFile => (f.id === t.file.id ? { ...f, status: 'SUPERSEDED' } : f));
  await ctx.db.save(project.id, 'rows', [
    ...data.rows.filter((r) => r.data.logType !== lt),
    // Rows of a file an admin deleted since then stay gone.
    ...before.rows.filter((r) => r.data.logType === lt && present.has(r.fileId)),
  ]);
  await ctx.db.save(project.id, 'corrections', [
    ...data.corrections.filter((c) => c.logType !== lt),
    ...before.corrections.filter((c) => c.logType === lt),
  ]);
  await ctx.db.save(project.id, 'files', [
    ...data.files.filter((f) => f.logType !== lt),
    ...before.files.filter((f) => f.logType === lt && present.has(f.id)),
    ...kept,
  ]);
  await ctx.db.saveProject({
    ...project,
    lists: before.project.lists,
    reviewDaysRev0: before.project.reviewDaysRev0,
    reviewDaysResubmission: before.project.reviewDaysResubmission,
    lastSyncedAt: before.project.lastSyncedAt,
  });
  await discardRun(ctx, t);
}

async function discardRun(ctx: HandlerContext, t: FileTarget): Promise<void> {
  const run = runOf(t.pf, t.file);
  if (run === undefined) return;
  const id = t.pf.project.id;
  const done = { ...run, status: 'DISCARDED' as const, finishedAt: ctx.nowIso() };
  const runs = await ctx.db.all(id, 'runs');
  await ctx.db.save(
    id,
    'runs',
    runs.map((r) => (r.id === run.id ? done : r)),
  );
  await dropUndoSnapshot(ctx, run.id);
}
