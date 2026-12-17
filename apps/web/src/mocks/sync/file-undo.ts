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
import { backText, oldFormatIn, type OldFormatCounts } from './old-format';
import { APPLIED_RUN, dropUndoSnapshot, loadUndoSnapshot, type UndoSnapshot } from './undo';

export interface UndoOk {
  readonly snapshot: UndoSnapshot;
  readonly restored: StoredFile | null;
  /** Set when `restored` is the old-format log this file had put aside (ADR-0011 A4). */
  readonly oldFormat: OldFormatCounts | null;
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
  const before = (source: StoredFile['source']) =>
    snapshot.files.find(
      (f) =>
        f.logType === file.logType &&
        f.status === 'ACTIVE' &&
        f.source === source &&
        t.pf.files.some((x) => x.id === f.id),
    );
  const previous = before(file.source);
  const restored = previous ?? before('LEGACY') ?? null;
  const switched = previous === undefined && restored !== null && file.source === 'UNIFIED';
  const rows = await ctx.db.all(t.pf.project.id, 'rows');
  const affected = rows.filter(
    (r) => r.data.logType === file.logType && !r.data.retired && r.removedAt === null,
  ).length;
  const oldFormat = switched ? oldFormatIn(snapshot.rows, file.logType) : null;
  return { ok: { snapshot, restored, oldFormat, affected } };
}

export function previewUndo(t: FileTarget, ok: UndoOk): FileActionPreview {
  return {
    action: 'UNDO',
    allowed: true,
    reason: null,
    consequence:
      ok.restored === null
        ? emptyLog(t)
        : backText(t.file, ok.restored, ok.oldFormat),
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
  // The undone file itself may be in the snapshot (it waited for a decision, or was used before): it ends as Undone.
  const earlier = before.files.filter((f) => f.id !== t.file.id);
  const known = new Set(earlier.map((f) => f.id));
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
    ...earlier.filter((f) => f.logType === lt && present.has(f.id)),
    ...kept,
  ]);
  // The facts a current-template file sets are kept nowhere else: an old-format log that comes back does not change them.
  if (ok.oldFormat === null)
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
