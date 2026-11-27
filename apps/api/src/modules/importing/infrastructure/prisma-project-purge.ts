import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient } from '../../../database';
import { uploadStorageKey } from '../../integrations/sharepoint';
import type { ImportProjectData, ImportingProjectCounts, PurgedProject } from '../application/project-purge';

/**
 * Importing's tables of one project, children first (foreign keys are Restrict). The submittal rows that point at the
 * files must already be gone (submittals' purge runs first). Legacy profiles still used by another project's file stay.
 */
@Injectable()
export class PrismaImportProjectData implements ImportProjectData {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {}

  private get db(): DbClient {
    return this.runner.current();
  }

  async countsOf(projectId: string): Promise<ImportingProjectCounts> {
    const [files, reviewRows] = await Promise.all([
      this.db.sourceFile.count({ where: { projectId } }),
      this.db.reviewRow.count({ where: { OR: [{ projectId }, { file: { projectId } }] } }),
    ]);
    return { files, reviewRows };
  }

  async purge(project: PurgedProject): Promise<{ readonly storageKeys: readonly string[] }> {
    const projectId = project.id;
    const ofProject = { OR: [{ projectId }, { file: { projectId } }] };
    const files = await this.db.sourceFile.findMany({ where: { projectId }, select: { storageKey: true } });
    await this.db.reviewRow.deleteMany({ where: ofProject });
    await this.db.syncRun.deleteMany({ where: ofProject });
    await this.db.sourceFile.deleteMany({ where: { projectId } });
    await this.db.mappingProfile.deleteMany({
      where: { kind: 'LEGACY', projectCode: { equals: project.code, mode: 'insensitive' }, sourceFiles: { none: {} } },
    });
    // `storageKey` holds the source reference (`upload:<key>`); the bytes live under the upload store's StoragePort key.
    const storageKeys = files.flatMap((f) => {
      const key = f.storageKey === null ? null : uploadStorageKey(f.storageKey);
      return key === null ? [] : [key];
    });
    return { storageKeys };
  }
}
