import { Inject, Injectable } from '@nestjs/common';
import type { SyncCounts } from '@innovo/contracts';
import type { DashboardFigures } from '@innovo/domain';
import { TransactionRunner, type Prisma } from '../../../database';
import type { FileCatalog, FileEntry, FileFilter, FileHistoryEntry, PersonRef } from '../application/file-catalog';
import { WITH_HOLDS, toRunView } from './run-mappers';

const INCLUDE = {
  profile: { select: { code: true } },
  project: { select: { code: true, name: true, status: true } },
  syncRuns: { where: { dryRun: false }, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }], take: 1, include: WITH_HOLDS },
} satisfies Prisma.SourceFileInclude;
type Row = Prisma.SourceFileGetPayload<{ include: typeof INCLUDE }>;

/** Display names of users by id (a plain id + name read; `identity` owns the users table, as in `submittals`). */
async function people(tx: TransactionRunner, ids: readonly (string | null)[]): Promise<Map<string, PersonRef>> {
  const unique = [...new Set(ids.filter((i): i is string => i !== null))];
  if (unique.length === 0) return new Map();
  const users = await tx.current().user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, { id: u.id, name: u.name }]));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const entryOf = (f: Row, names: Map<string, PersonRef>): FileEntry => {
  const run = f.syncRuns[0];
  return {
    file: {
      id: f.id, projectId: f.projectId, logType: f.logType, source: f.source, origin: f.origin, sharepointItemId: f.sharepointItemId,
      eTag: f.eTag, path: f.path, fileName: f.fileName, lastModifiedAt: f.lastModifiedAt.toISOString(), sha256: f.contentSha256,
      storageKey: f.storageKey, profileId: f.profile?.code ?? null, status: f.status, lastSyncRunId: f.lastSyncRunId, replacesFileId: f.replacesFileId,
    },
    projectCode: f.project?.code ?? null,
    projectName: f.project?.name ?? null,
    uploadedBy: f.createdBy === null ? null : (names.get(f.createdBy) ?? null),
    uploadedAt: f.createdAt.toISOString(),
    undoneAt: f.undoneAt?.toISOString() ?? null,
    missingSince: f.missingSince?.toISOString() ?? null,
    projectArchived: f.project?.status === 'ARCHIVED',
    dashboardFigures: f.dashboardFigures as unknown as DashboardFigures | null,
    lastRun:
      run === undefined
        ? null
        : {
            id: run.id, status: run.status, counts: run.counts as unknown as SyncCounts,
            rejectReason: run.rejectReason === null ? null : (run.rejectReason as unknown as NonNullable<FileEntry['lastRun']>['rejectReason']),
            holds: toRunView(run).holds, startedAt: run.startedAt.toISOString(), finishedAt: run.finishedAt?.toISOString() ?? null,
          },
  };
};

@Injectable()
export class PrismaFileCatalog implements FileCatalog {
  constructor(@Inject(TransactionRunner) private readonly tx: TransactionRunner) {}

  async list(filter: FileFilter): Promise<FileEntry[]> {
    // Ids are UUIDs in the database: a filter that is not one cannot match a row and must not reach a uuid column.
    const notUuid = (value: string | undefined): boolean => value !== undefined && !UUID.test(value);
    if (notUuid(filter.projectId) || notUuid(filter.uploadedBy)) return [];
    const created = { ...(filter.from === undefined ? {} : { gte: filter.from }), ...(filter.to === undefined ? {} : { lte: filter.to }) };
    const rows = await this.tx.current().sourceFile.findMany({
      include: INCLUDE,
      where: {
        syncRuns: { some: { dryRun: false } },
        ...(filter.projectId === undefined ? {} : { projectId: filter.projectId }),
        ...(filter.logType === undefined ? {} : { logType: filter.logType }),
        ...(filter.uploadedBy === undefined ? {} : { createdBy: filter.uploadedBy }),
        ...(Object.keys(created).length === 0 ? {} : { createdAt: created }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    const names = await people(this.tx, rows.map((r) => r.createdBy));
    return rows.map((r) => entryOf(r, names));
  }

  async get(fileId: string): Promise<FileEntry | null> {
    if (!UUID.test(fileId)) return null;
    const row = await this.tx.current().sourceFile.findUnique({ where: { id: fileId }, include: INCLUDE });
    if (row === null) return null;
    return entryOf(row, await people(this.tx, [row.createdBy]));
  }

  async history(fileId: string): Promise<FileHistoryEntry[]> {
    const runs = await this.tx.current().syncRun.findMany({
      where: { fileId, dryRun: false },
      include: WITH_HOLDS,
      orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
    });
    const names = await people(this.tx, runs.map((r) => r.createdBy));
    return runs.map((r) => ({ run: toRunView(r), by: r.createdBy === null ? null : (names.get(r.createdBy) ?? null) }));
  }
}
