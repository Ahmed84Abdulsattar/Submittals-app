import { Inject, Injectable } from '@nestjs/common';
import type { LogType, SourceFileRef } from '@innovo/contracts';
import type { DashboardFigures } from '@innovo/domain';
import { Prisma, TransactionRunner, type DbClient } from '../../../database';
import type { ProjectFiles, ProjectFilesReader } from '../application';

type FileRow = Prisma.SourceFileGetPayload<{ include: { profile: { select: { code: true } } } }>;

const toRef = (row: FileRow): SourceFileRef => ({
  id: row.id,
  projectId: row.projectId,
  logType: row.logType,
  source: row.source,
  origin: row.origin,
  sharepointItemId: row.sharepointItemId,
  eTag: row.eTag,
  path: row.path,
  fileName: row.fileName,
  lastModified: row.lastModifiedAt.toISOString(),
  templateVersion: row.templateVersion,
  profileId: row.profile?.code ?? null,
  status: row.status,
  lastSyncRunId: row.lastSyncRunId,
});

const dashboardOf = (row: FileRow | null): DashboardFigures | null => (row?.dashboardFigures ?? null) as unknown as DashboardFigures | null;

/** Read side of `source_files`: the current unified file per log type plus every legacy file. */
@Injectable()
export class PrismaProjectFilesReader implements ProjectFilesReader {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async filesOf(projectId: string): Promise<ProjectFiles> {
    const rows = await this.db.sourceFile.findMany({
      where: { projectId },
      include: { profile: { select: { code: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const current = (logType: LogType): FileRow | null =>
      rows.filter((r) => r.logType === logType && r.source === 'UNIFIED' && r.status === 'ACTIVE').at(-1) ?? null;
    const [SD, MS, AB] = [current('SD'), current('MS'), current('AB')];
    const ref = (row: FileRow | null): SourceFileRef | null => (row === null ? null : toRef(row));
    return {
      sourceFiles: { SD: ref(SD), MS: ref(MS), AB: ref(AB), legacy: rows.filter((r) => r.source === 'LEGACY').map(toRef) },
      dashboards: { SD: dashboardOf(SD), MS: dashboardOf(MS), AB: dashboardOf(AB) },
    };
  }
}
