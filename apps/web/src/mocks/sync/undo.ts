import type { SyncRun, UndoImportResult } from '@innovo/contracts';
import type { HandlerContext } from '../context';
import { MockProblem, notFound } from '../problem';
import type { StoredCorrection, StoredFile, StoredProject, StoredRow } from '../stored';
import { refuseArchived } from './archived';
import type { CommitArgs } from './commit-args';

/**
 * D31: an admin can undo the newest applied import of a project (the data before it comes back) and delete an uploaded
 * file that is no longer in service. The mock keeps a snapshot of the project's data under `undo:<runId>` at commit time.
 */

export interface UndoSnapshot {
  readonly project: StoredProject;
  readonly rows: StoredRow[];
  readonly corrections: StoredCorrection[];
  readonly files: StoredFile[];
}

export const APPLIED_RUN: readonly SyncRun['status'][] = ['SUCCEEDED', 'SUCCEEDED_WITH_WARNINGS'];
const APPLIED = APPLIED_RUN;
const snapshotKey = (runId: string): string => `undo:${runId}`;

/** The project's data from before the run, or null when it is no longer kept. */
export async function loadUndoSnapshot(
  ctx: HandlerContext,
  runId: string,
): Promise<UndoSnapshot | null> {
  const raw = await ctx.db.blob(snapshotKey(runId));
  return raw === null ? null : (JSON.parse(new TextDecoder().decode(raw)) as UndoSnapshot);
}

/** Stores a snapshot taken earlier under another run (a re-read of the same file keeps its original "before"). */
export const putUndoSnapshot = (
  ctx: HandlerContext,
  runId: string,
  snapshot: UndoSnapshot,
): Promise<void> =>
  ctx.db.putBlob(snapshotKey(runId), new TextEncoder().encode(JSON.stringify(snapshot)));

export const dropUndoSnapshot = (ctx: HandlerContext, runId: string): Promise<void> =>
  ctx.db.deleteBlob(snapshotKey(runId));

export async function saveUndoSnapshot(ctx: HandlerContext, args: CommitArgs): Promise<void> {
  const { data } = args;
  const snapshot: UndoSnapshot = {
    project: data.project,
    rows: [...data.rows],
    corrections: [...data.corrections],
    files: [...data.files],
  };
  await ctx.db.putBlob(snapshotKey(args.runId), new TextEncoder().encode(JSON.stringify(snapshot)));
}

const notPossible = (detail: string) => new MockProblem('IMPORT_UNDO_NOT_POSSIBLE', detail);

/** The file an undo goes back to: the current-template one, else the old-format log that was put aside. */
function inUseBefore(before: UndoSnapshot, run: SyncRun): StoredFile | undefined {
  const active = before.files.filter((f) => f.logType === run.logType && f.status === 'ACTIVE');
  return active.find((f) => f.source === 'UNIFIED') ?? active.find((f) => f.source === 'LEGACY');
}

/** POST .../sync-runs/{runId}/undo (admin). */
export async function undoImport(
  ctx: HandlerContext,
  project: StoredProject,
  runId: string,
): Promise<UndoImportResult> {
  refuseArchived(project);
  const runs = await ctx.db.all(project.id, 'runs');
  const index = runs.findIndex((r) => r.id === runId);
  const run = runs[index];
  if (run === undefined) throw notFound(`Sync run "${runId}"`);
  if (!APPLIED.includes(run.status))
    throw notPossible('Only an import that was applied can be undone.');
  if (runs.slice(index + 1).some((r) => APPLIED.includes(r.status)))
    throw notPossible('A newer import exists. Undo that one first.');
  const raw = await ctx.db.blob(snapshotKey(runId));
  if (raw === null) throw notPossible('The data from before this import is no longer kept.');
  const before = JSON.parse(new TextDecoder().decode(raw)) as UndoSnapshot;
  const files = await ctx.db.all(project.id, 'files');
  // The undone file may be in the snapshot (it waited for a decision, or was used before): it ends as Undone.
  const earlier = before.files.filter((f) => f.id !== run.fileId);
  const known = new Set(earlier.map((f) => f.id));
  const kept = files
    .filter((f) => !known.has(f.id))
    .map((f): StoredFile => (f.id === run.fileId ? { ...f, status: 'SUPERSEDED' } : f));
  const restored = inUseBefore(before, run);
  // ADR-0011 A4: when the old-format log comes back, the project's facts stay as the undone file set them.
  if (restored?.source !== 'LEGACY') await ctx.db.saveProject(before.project);
  await ctx.db.save(project.id, 'rows', before.rows);
  await ctx.db.save(project.id, 'corrections', before.corrections);
  await ctx.db.save(project.id, 'files', [...earlier, ...kept]);
  const undone: SyncRun = { ...run, status: 'DISCARDED', finishedAt: ctx.nowIso() };
  await ctx.db.save(
    project.id,
    'runs',
    runs.map((r) => (r.id === runId ? undone : r)),
  );
  await ctx.db.deleteBlob(snapshotKey(runId));
  return { run: undone, restoredFileId: restored?.id ?? null };
}

/** DELETE .../source-files/{fileId} (admin): only an uploaded file that is not in service and holds no live rows. */
export async function deleteSourceFile(
  ctx: HandlerContext,
  project: StoredProject,
  fileId: string,
): Promise<void> {
  const files = await ctx.db.all(project.id, 'files');
  const file = files.find((f) => f.id === fileId);
  if (file === undefined) throw notFound(`File "${fileId}"`);
  const refuse = (detail: string) => new MockProblem('FILE_NOT_DELETABLE', detail);
  if (file.status === 'ACTIVE') throw refuse('This is the active file. Upload a newer one first.');
  if (file.origin === 'SHAREPOINT')
    throw refuse('Files read from SharePoint cannot be deleted here.');
  const rows = await ctx.db.all(project.id, 'rows');
  if (rows.some((r) => r.fileId === fileId && r.removedAt === null))
    throw refuse('Rows of this file are still part of the register history.');
  await ctx.db.save(
    project.id,
    'files',
    files.filter((f) => f.id !== fileId),
  );
  await ctx.db.deleteBlob(`file:${fileId}`);
}
