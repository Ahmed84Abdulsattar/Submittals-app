import { Inject, Injectable } from '@nestjs/common';
import type { SyncCounts } from '@innovo/contracts';
import type { DashboardFigures } from '@innovo/domain';
import { TransactionRunner, isUuid, onlyUuids, type DbClient, type Prisma } from '../../../database';
import type { FileCatalog, FileEntry, FileFilter, FileHistoryEntry, PersonRef, RelevantFiles } from '../application/file-catalog';
import { WITH_HOLDS, toRunView } from './run-mappers';

const INCLUDE = {
  profile: { select: { code: true } },
  project: { select: { code: true, name: true, status: true } },
  syncRuns: { where: { dryRun: false }, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }], take: 1, include: WITH_HOLDS },
} satisfies Prisma.SourceFileInclude;
type Row = Prisma.SourceFileGetPayload<{ include: typeof INCLUDE }>;
type FileWhere = Prisma.SourceFileWhereInput;

/** Newest first, the order of every list (and of the "newest of" reads below). */
const NEWEST_FIRST = [{ createdAt: 'desc' }, { id: 'asc' }] satisfies Prisma.SourceFileOrderByWithRelationInput[];
/** A file is listed once it had a real (not dry) run. */
const LISTED: FileWhere = { syncRuns: { some: { dryRun: false } } };

/** The plain parts of a filter. Ids are UUIDs in the database: a value that is not one cannot match and must not reach a uuid column. */
function plainWhere(filter: FileFilter): FileWhere[] | null {
  const notUuid = (value: string | undefined): boolean => value !== undefined && !isUuid(value);
  if (notUuid(filter.projectId) || notUuid(filter.uploadedBy)) return null;
  const created = { ...(filter.from === undefined ? {} : { gte: filter.from }), ...(filter.to === undefined ? {} : { lte: filter.to }) };
  return [
    filter.projectId === undefined ? {} : { projectId: filter.projectId },
    filter.projectIds === undefined ? {} : { projectId: { in: onlyUuids(filter.projectIds) } },
    filter.hasProject === undefined ? {} : { projectId: filter.hasProject ? { not: null } : null },
    filter.logType === undefined ? {} : { logType: filter.logType },
    filter.uploadedBy === undefined ? {} : { createdBy: filter.uploadedBy },
    Object.keys(created).length === 0 ? {} : { createdAt: created },
    filter.sharepointItemId === undefined ? {} : { sharepointItemId: filter.sharepointItemId },
    filter.ids === undefined ? {} : { id: { in: onlyUuids(filter.ids) } },
  ].filter((part) => Object.keys(part).length > 0);
}

/** `RelevantFiles.newestOfLog`: PostgreSQL picks the newest listed file of each log, in the order of `NEWEST_FIRST`. */
const newestOfLogs = (db: DbClient): Promise<{ id: string }[]> => db.$queryRaw<{ id: string }[]>`
  SELECT DISTINCT ON (f.project_id, f.log_type) f.id::text AS id
  FROM source_files f
  WHERE f.project_id IS NOT NULL AND EXISTS (SELECT 1 FROM sync_runs r WHERE r.file_id = f.id AND r.dry_run = false)
  ORDER BY f.project_id, f.log_type, f.created_at DESC, f.id ASC`;

/** `RelevantFiles.newestOfUnmatchedItem`: the newest listed file of each SharePoint item that ever had a file without a project. */
const newestOfUnmatchedItems = (db: DbClient): Promise<{ id: string }[]> => db.$queryRaw<{ id: string }[]>`
  SELECT DISTINCT ON (f.sharepoint_item_id) f.id::text AS id
  FROM source_files f
  WHERE f.sharepoint_item_id IN (SELECT u.sharepoint_item_id FROM source_files u WHERE u.project_id IS NULL AND u.sharepoint_item_id IS NOT NULL)
    AND EXISTS (SELECT 1 FROM sync_runs r WHERE r.file_id = f.id AND r.dry_run = false)
  ORDER BY f.sharepoint_item_id, f.created_at DESC, f.id ASC`;

/** The files `only` keeps, as one condition: a status, or one of the ids the database picked as the newest of a group. */
async function relevantWhere(db: DbClient, only: RelevantFiles): Promise<FileWhere> {
  const logs = only.newestOfLog === true ? await newestOfLogs(db) : [];
  const items = only.newestOfUnmatchedItem === true ? await newestOfUnmatchedItems(db) : [];
  const ids = [...logs, ...items].map((r) => r.id);
  const statuses = only.statuses ?? [];
  return {
    OR: [
      ...(statuses.length === 0 ? [] : [{ status: { in: [...statuses] } }]),
      ...(ids.length === 0 ? [] : [{ id: { in: ids } }]),
    ],
  };
}

/** Display names of users by id (a plain id + name read; `identity` owns the users table, as in `submittals`). */
async function people(tx: TransactionRunner, ids: readonly (string | null)[]): Promise<Map<string, PersonRef>> {
  const unique = [...new Set(ids.filter((i): i is string => i !== null))];
  if (unique.length === 0) return new Map();
  const users = await tx.current().user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, { id: u.id, name: u.name }]));
}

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
    const plain = plainWhere(filter);
    if (plain === null) return [];
    const only = filter.only === undefined ? [] : [await relevantWhere(this.tx.current(), filter.only)];
    const rows = await this.tx.current().sourceFile.findMany({
      include: INCLUDE,
      where: { AND: [LISTED, ...plain, ...only] },
      orderBy: NEWEST_FIRST,
      ...(filter.take === undefined ? {} : { take: filter.take }),
    });
    const names = await people(this.tx, rows.map((r) => r.createdBy));
    return rows.map((r) => entryOf(r, names));
  }

  /** One statement: the newest real run of each file of the projects (as `INCLUDE` picks it), the latest finish per project. */
  async lastImportsOf(projectIds: readonly string[]): Promise<Map<string, Date>> {
    const ids = onlyUuids(projectIds);
    if (ids.length === 0) return new Map();
    const rows = await this.tx.current().$queryRaw<{ projectId: string; lastImportAt: Date }[]>`
      SELECT f.project_id::text AS "projectId", max(r.finished_at) AS "lastImportAt"
      FROM source_files f
      CROSS JOIN LATERAL (
        SELECT s.status, s.finished_at FROM sync_runs s
        WHERE s.file_id = f.id AND s.dry_run = false
        ORDER BY s.started_at DESC, s.id ASC
        LIMIT 1
      ) r
      WHERE f.project_id = ANY(${ids}::uuid[]) AND r.status::text <> 'DISCARDED' AND r.finished_at IS NOT NULL
      GROUP BY f.project_id`;
    return new Map(rows.map((r) => [r.projectId, r.lastImportAt] as const));
  }

  async get(fileId: string): Promise<FileEntry | null> {
    if (!isUuid(fileId)) return null;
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
