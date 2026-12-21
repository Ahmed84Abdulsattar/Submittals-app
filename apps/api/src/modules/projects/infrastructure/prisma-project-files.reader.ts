import { Inject, Injectable } from '@nestjs/common';
import type { LogType, SourceFileRef } from '@innovo/contracts';
import type { DashboardFigures } from '@innovo/domain';
import { TransactionRunner, type DbClient } from '../../../database';
import type { ProjectFiles, ProjectFilesReader } from '../application';
import { SOURCE_FILE_WITH_PROFILE, sourceFileRefOf, type SourceFileWithProfile } from './source-file-ref';

type FileRow = SourceFileWithProfile;

const dashboardOf = (row: FileRow | null): DashboardFigures | null => (row?.dashboardFigures ?? null) as unknown as DashboardFigures | null;

/** Read side of `source_files`: the current unified file per log type plus every legacy file. */
@Injectable()
export class PrismaProjectFilesReader implements ProjectFilesReader {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  /** Only the files it shows are read (N2: every SharePoint version is a file of its own): the ACTIVE unified ones and the legacy ones. */
  async filesOf(projectId: string): Promise<ProjectFiles> {
    const rows = await this.db.sourceFile.findMany({
      where: { projectId, OR: [{ source: 'UNIFIED', status: 'ACTIVE' }, { source: 'LEGACY' }] },
      include: SOURCE_FILE_WITH_PROFILE,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const current = (logType: LogType): FileRow | null =>
      rows.filter((r) => r.logType === logType && r.source === 'UNIFIED' && r.status === 'ACTIVE').at(-1) ?? null;
    const [SD, MS, AB] = [current('SD'), current('MS'), current('AB')];
    const ref = (row: FileRow | null): SourceFileRef | null => (row === null ? null : sourceFileRefOf(row));
    return {
      sourceFiles: { SD: ref(SD), MS: ref(MS), AB: ref(AB), legacy: rows.filter((r) => r.source === 'LEGACY').map(sourceFileRefOf) },
      dashboards: { SD: dashboardOf(SD), MS: dashboardOf(MS), AB: dashboardOf(AB) },
    };
  }
}
