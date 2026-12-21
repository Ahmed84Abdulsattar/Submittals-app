import { Inject, Injectable } from '@nestjs/common';
import type { SourceFileRef } from '@innovo/contracts';
import type { LogType, RowSource } from '@innovo/domain';
import { Prisma, TransactionRunner } from '../../../database';
import { SOURCE_FILE_WITH_PROFILE, sourceFileRefOf, type SourceFileWithProfile } from '../../projects';
import type { FileRepository, FileWrite, SharePointItem, StoredFile } from '../application/ports';
import { handCopyToSweep } from './sweep-note';

const isForeignKeyViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === 'P2003';

const WITH_PROFILE = SOURCE_FILE_WITH_PROFILE;
type FileRow = SourceFileWithProfile;

const toStored = (f: FileRow): StoredFile => ({
  id: f.id,
  projectId: f.projectId,
  logType: f.logType,
  source: f.source,
  origin: f.origin,
  sharepointItemId: f.sharepointItemId,
  eTag: f.eTag,
  path: f.path,
  fileName: f.fileName,
  lastModifiedAt: f.lastModifiedAt.toISOString(),
  sha256: f.contentSha256,
  storageKey: f.storageKey,
  profileId: f.profile?.code ?? null,
  status: f.status,
  lastSyncRunId: f.lastSyncRunId,
  replacesFileId: f.replacesFileId,
});

const columnsOf = (file: FileWrite, profileId: string | null) => ({
  projectId: file.projectId,
  logType: file.logType,
  source: file.source,
  origin: file.origin,
  sharepointItemId: file.sharepointItemId,
  eTag: file.eTag,
  path: file.path,
  fileName: file.fileName,
  lastModifiedAt: file.lastModifiedAt,
  sizeBytes: file.sizeBytes === null ? null : BigInt(file.sizeBytes),
  contentSha256: file.sha256,
  storageKey: file.storageKey,
  templateVersion: file.templateVersion,
  profileId,
  status: file.status,
  lastSyncRunId: file.lastSyncRunId,
  replacesFileId: file.replacesFileId,
  dashboardFigures: file.dashboardFigures === null ? Prisma.DbNull : { excel: { ...file.dashboardFigures.excel }, app: { ...file.dashboardFigures.app } },
  createdBy: file.createdBy,
});

/** `source_files`: one row per file version read (an upload, a SharePoint version); only one is ACTIVE per project + log. */
@Injectable()
export class PrismaFileRepository implements FileRepository {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async save(file: FileWrite): Promise<void> {
    // A file that is in use again is no longer "undone".
    const data = { ...columnsOf(file, await this.profileRow(file)), ...(file.status === 'ACTIVE' ? { undoneAt: null } : {}) };
    await this.tx.current().sourceFile.upsert({ where: { id: file.id }, create: { id: file.id, ...data }, update: data });
  }

  /**
   * Mapping profiles are code (packages/importer); the table keeps one row per profile id the first time a file uses it.
   * INSERT ... ON CONFLICT DO NOTHING, then read: atomic when two first imports register the same profile at once
   * (Prisma's upsert with an empty update reads, then inserts, and the second one failed with P2002).
   */
  private async profileRow(file: FileWrite): Promise<string | null> {
    if (file.profileId === null) return null;
    const db = this.tx.current();
    await db.mappingProfile.createMany({
      data: [{ code: file.profileId, kind: file.source, name: file.profileId, logType: file.logType }],
      skipDuplicates: true,
    });
    const row = await db.mappingProfile.findUniqueOrThrow({ where: { code: file.profileId }, select: { id: true } });
    return row.id;
  }

  async setStatus(fileIds: readonly string[], status: 'ACTIVE' | 'SUPERSEDED' | 'REJECTED'): Promise<void> {
    await this.tx.current().sourceFile.updateMany({ where: { id: { in: [...fileIds] } }, data: { status } });
  }

  async markUndone(fileId: string, at: Date): Promise<void> {
    await this.tx.current().sourceFile.update({ where: { id: fileId }, data: { status: 'REJECTED', undoneAt: at } });
  }

  async get(fileId: string): Promise<StoredFile | null> {
    const row = await this.tx.current().sourceFile.findUnique({ where: { id: fileId }, include: WITH_PROFILE });
    return row === null ? null : toStored(row);
  }

  async findActiveBySha(source: RowSource, sha256: string): Promise<StoredFile | null> {
    const row = await this.tx.current().sourceFile.findFirst({
      include: WITH_PROFILE,
      where: { source, status: 'ACTIVE', contentSha256: sha256 },
      orderBy: { createdAt: 'desc' },
    });
    return row === null ? null : toStored(row);
  }

  /** A version counts as read unless its only run FAILED (a failed attempt is retried, a rejected file is not). */
  async findSharePointVersion(itemId: string, eTag: string): Promise<StoredFile | null> {
    const row = await this.tx.current().sourceFile.findFirst({
      include: WITH_PROFILE,
      where: { sharepointItemId: itemId, eTag, syncRuns: { none: { status: 'FAILED' } } },
      orderBy: { createdAt: 'desc' },
    });
    return row === null ? null : toStored(row);
  }

  async newestOfItem(itemId: string): Promise<StoredFile | null> {
    const row = await this.tx.current().sourceFile.findFirst({
      include: WITH_PROFILE,
      where: { sharepointItemId: itemId, projectId: { not: null } },
      orderBy: { createdAt: 'desc' },
    });
    return row === null ? null : toStored(row);
  }

  async markGone(itemIds: readonly string[], at: Date): Promise<void> {
    const where = { sharepointItemId: { in: [...itemIds] }, missingSince: null };
    await this.tx.current().sourceFile.updateMany({ where, data: { missingSince: at } });
  }

  /** Only files read from an item (or that follow one); uploads that never met SharePoint have no item id and stay as they are. */
  async markGoneExcept(listedItemIds: readonly string[], listedAt: Date, at: Date): Promise<void> {
    const where = { sharepointItemId: { not: null, notIn: [...listedItemIds] }, missingSince: null, updatedAt: { lte: listedAt } };
    await this.tx.current().sourceFile.updateMany({ where, data: { missingSince: at } });
  }

  async failedSharePointVersion(itemId: string, eTag: string): Promise<{ fileId: string; runId: string } | null> {
    const row = await this.tx.current().sourceFile.findFirst({
      select: { id: true, lastSyncRunId: true },
      where: { sharepointItemId: itemId, eTag, status: 'REJECTED', syncRuns: { some: { status: 'FAILED' } } },
      orderBy: { createdAt: 'desc' },
    });
    const runId = row?.lastSyncRunId ?? null;
    return row === null || runId === null ? null : { fileId: row.id, runId };
  }

  async markFound(itemId: string): Promise<void> {
    const where = { sharepointItemId: itemId, missingSince: { not: null } };
    await this.tx.current().sourceFile.updateMany({ where, data: { missingSince: null } });
  }

  async followItem(fileId: string, item: SharePointItem): Promise<void> {
    const data = { sharepointItemId: item.itemId, eTag: item.eTag, path: item.path, missingSince: null };
    await this.tx.current().sourceFile.update({ where: { id: fileId }, data });
  }

  async ofLog(projectId: string, logType: LogType): Promise<StoredFile[]> {
    const rows = await this.tx.current().sourceFile.findMany({ include: WITH_PROFILE, where: { projectId, logType }, orderBy: { createdAt: 'asc' } });
    return rows.map(toStored);
  }

  async activeUnifiedOf(projectIds: readonly string[]): Promise<StoredFile[]> {
    if (projectIds.length === 0) return [];
    const rows = await this.tx.current().sourceFile.findMany({
      include: WITH_PROFILE,
      where: { projectId: { in: [...projectIds] }, source: 'UNIFIED', status: 'ACTIVE' },
      orderBy: [{ logType: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toStored);
  }

  async activeUnified(projectId: string, logType: LogType | null): Promise<StoredFile[]> {
    const rows = await this.tx.current().sourceFile.findMany({
      include: WITH_PROFILE,
      where: { projectId, source: 'UNIFIED', status: 'ACTIVE', ...(logType === null ? {} : { logType }) },
      orderBy: { logType: 'asc' },
    });
    return rows.map(toStored);
  }

  /**
   * Rows still pointing at the file (legacy history) make the database refuse the delete: the foreign key is the guard,
   * so `importing` never reads another module's table. The caller throws on `false` inside its unit of work, so the partial delete rolls back.
   * The stored copy of an uploaded file is handed to `importing.sweep-uploads` in the same transaction (sweep-note.ts).
   */
  async deleteWithRuns(fileId: string): Promise<boolean> {
    const db = this.tx.current();
    const runs = await db.syncRun.findMany({ where: { fileId }, select: { id: true } });
    const runIds = runs.map((r) => r.id);
    try {
      await db.rowWarning.deleteMany({ where: { syncRunId: { in: runIds } } });
      await db.skippedRow.deleteMany({ where: { syncRunId: { in: runIds } } });
      await db.reviewRow.deleteMany({ where: { fileId } });
      await db.syncHold.deleteMany({ where: { syncRunId: { in: runIds } } });
      await db.syncRun.deleteMany({ where: { id: { in: runIds } } });
      const deleted = await db.sourceFile.delete({ where: { id: fileId }, select: { storageKey: true } });
      await handCopyToSweep(db, fileId, deleted.storageKey);
      return true;
    } catch (error) {
      if (isForeignKeyViolation(error)) return false;
      throw error;
    }
  }

  async list(projectId: string): Promise<SourceFileRef[]> {
    const rows = await this.tx.current().sourceFile.findMany({
      include: WITH_PROFILE,
      where: { projectId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(sourceFileRefOf);
  }
}
