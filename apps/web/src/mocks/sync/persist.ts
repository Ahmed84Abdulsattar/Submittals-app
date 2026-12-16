import type { RowWarning, SkippedRow, SyncRun } from '@innovo/contracts';
import type { MockDb } from '../db';
import type {
  StoredCorrection,
  StoredFile,
  StoredProject,
  StoredReviewRow,
  StoredRow,
  StoredSubmittalChange,
} from '../stored';

/** Insert or replace by `id`, keeping the order of what is already there. */
export function upsertById<T extends { readonly id: string }>(
  list: readonly T[],
  items: readonly T[],
): T[] {
  const incoming = new Map(items.map((i) => [i.id, i]));
  const merged = list.map((existing) => incoming.get(existing.id) ?? existing);
  const known = new Set(list.map((i) => i.id));
  return [...merged, ...items.filter((i) => !known.has(i.id))];
}

/** What one sync run leaves in storage. Everything is optional: a rejected or held run stores only the records. */
export interface RunRecords {
  readonly project?: StoredProject;
  readonly files?: readonly StoredFile[];
  readonly run: SyncRun;
  readonly skipped?: readonly SkippedRow[];
  /** Rows held for review; replaces the stored rows of the files they belong to. */
  readonly reviewRows?: readonly StoredReviewRow[];
  readonly warnings?: readonly RowWarning[];
  readonly rows?: readonly StoredRow[];
  readonly corrections?: readonly StoredCorrection[];
  /** Added to what earlier runs recorded. */
  readonly changes?: readonly StoredSubmittalChange[];
}

/** Writes a run and what it changed. Rows and corrections replace the stored collections when given. */
export async function saveRun(db: MockDb, projectId: string, records: RunRecords): Promise<void> {
  if (records.project !== undefined) await db.saveProject(records.project);
  if (records.files !== undefined) {
    await db.save(projectId, 'files', upsertById(await db.all(projectId, 'files'), records.files));
  }
  await db.save(projectId, 'runs', upsertById(await db.all(projectId, 'runs'), [records.run]));
  if (records.skipped !== undefined) {
    const kept = (await db.all(projectId, 'skipped')).filter((s) => s.syncRunId !== records.run.id);
    await db.save(projectId, 'skipped', [...kept, ...records.skipped]);
  }
  if (records.reviewRows !== undefined) {
    const files = new Set(records.reviewRows.map((r) => r.fileId));
    for (const f of records.files ?? []) files.add(f.id);
    const kept = (await db.all(projectId, 'reviewRows')).filter((r) => !files.has(r.fileId));
    await db.save(projectId, 'reviewRows', [...kept, ...records.reviewRows]);
  }
  if (records.warnings !== undefined) {
    const kept = (await db.all(projectId, 'warnings')).filter(
      (w) => w.syncRunId !== records.run.id,
    );
    await db.save(projectId, 'warnings', [...kept, ...records.warnings]);
  }
  if (records.rows !== undefined) await db.save(projectId, 'rows', [...records.rows]);
  if (records.corrections !== undefined)
    await db.save(projectId, 'corrections', [...records.corrections]);
  if (records.changes !== undefined && records.changes.length > 0)
    await db.save(projectId, 'changes', [...(await db.all(projectId, 'changes')), ...records.changes]);
}
