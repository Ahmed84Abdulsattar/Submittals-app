import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, replacedFilesBefore, tryLockLog, type Prisma } from '../../../database';
import type { FileHistory, OldFile } from '../application/prune-file-history.use-case';
import { PRUNABLE_FILE_STATUSES } from '../domain/file-retention';
import { handCopyToSweep } from './sweep-note';

const isForeignKeyViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === 'P2003';

/** Thrown inside the transaction to roll it back when the file is no longer the one that was read. */
class FileChangedSince extends Error {}

/** `source_files` and the tables of its runs, children first (sync_runs -> source_files is Restrict). Runs as SYSTEM. */
@Injectable()
export class PrismaFileHistory implements FileHistory {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async replacedBefore(before: Date): Promise<readonly OldFile[]> {
    const rows = await replacedFilesBefore(this.tx.current(), before);
    return rows.map(({ storageKey, ...row }) => ({ ...row, storageRef: storageKey }));
  }

  async forget(file: OldFile, cutoff: Date): Promise<boolean> {
    try {
      return await this.tx.run(async (db) => {
        // A sync, undo or reuse of the log holds this lock: skip the file tonight rather than wait.
        if (file.projectId !== null && !(await tryLockLog(db, `${file.projectId}:${file.logType}`))) return false;
        if (!(await this.unchangedSince(db, file, cutoff))) return false;
        await this.deleteWithRuns(db, file.id);
        // An uploaded file's bytes are left to `importing.sweep-uploads` (sweep-note.ts).
        await handCopyToSweep(db, file.id, file.storageRef);
        await db.auditLog.create({
          data: {
            projectId: file.projectId,
            actorId: null,
            action: 'source-file.pruned',
            entityType: 'source_file',
            entityId: file.id,
            after: { fileName: file.fileName, status: file.status, origin: file.origin, lastActivityAt: file.lastActivityAt.toISOString() },
            reason: 'file history retention: replaced or refused, unused for 90 days',
          },
        });
        return true;
      });
    } catch (error) {
      if (isForeignKeyViolation(error) || error instanceof FileChangedSince) return false;
      throw error;
    }
  }

  /** Still replaced / refused as read, and no run of it started or ended since `cutoff`. */
  private async unchangedSince(db: Prisma.TransactionClient, file: OldFile, cutoff: Date): Promise<boolean> {
    const same = await db.sourceFile.count({
      where: { id: file.id, status: { in: [...PRUNABLE_FILE_STATUSES] }, updatedAt: file.updatedAt },
    });
    if (same === 0) return false;
    const recent = await db.syncRun.count({
      where: { fileId: file.id, OR: [{ startedAt: { gte: cutoff } }, { finishedAt: { gte: cutoff } }] },
    });
    return recent === 0;
  }

  private async deleteWithRuns(db: Prisma.TransactionClient, fileId: string): Promise<void> {
    const runIds = (await db.syncRun.findMany({ where: { fileId }, select: { id: true } })).map((r) => r.id);
    await db.rowWarning.deleteMany({ where: { syncRunId: { in: runIds } } });
    await db.skippedRow.deleteMany({ where: { syncRunId: { in: runIds } } });
    await db.reviewRow.deleteMany({ where: { OR: [{ fileId }, { syncRunId: { in: runIds } }] } });
    await db.syncHold.deleteMany({ where: { syncRunId: { in: runIds } } });
    await db.syncRun.deleteMany({ where: { id: { in: runIds } } });
    const gone = await db.sourceFile.deleteMany({ where: { id: fileId, status: { in: [...PRUNABLE_FILE_STATUSES] } } });
    if (gone.count !== 1) throw new FileChangedSince();
  }
}
