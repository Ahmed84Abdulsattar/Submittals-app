import { Inject, Injectable } from '@nestjs/common';
import type { LogType, Project, SourceFileRef } from '@innovo/contracts';
import { Prisma, TransactionRunner, type DbClient } from '../../../database';
import type { ProjectFilesReader } from '../application';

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

/** Read side of `source_files`: the current unified file per log type plus every legacy file. */
@Injectable()
export class PrismaProjectFilesReader implements ProjectFilesReader {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async sourceFilesOf(projectId: string): Promise<Project['sourceFiles']> {
    const rows = await this.db.sourceFile.findMany({
      where: { projectId },
      include: { profile: { select: { code: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const current = (logType: LogType): SourceFileRef | null => {
      const match = rows.filter(
        (r) => r.logType === logType && r.source === 'UNIFIED' && r.status === 'ACTIVE',
      );
      const last = match.at(-1);
      return last === undefined ? null : toRef(last);
    };
    return {
      SD: current('SD'),
      MS: current('MS'),
      AB: current('AB'),
      legacy: rows.filter((r) => r.source === 'LEGACY').map(toRef),
    };
  }
}
