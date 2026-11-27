import { Inject, Injectable } from '@nestjs/common';
import { TransactionRunner, type DbClient } from '../../../database';
import { ProjectRemoval, type RemovableProject } from '../application/project-removal';
import { isUuid } from './uuid';

/** Members, Lists (reference sets), location values, the photo row and the project row; children first. */
@Injectable()
export class PrismaProjectRemoval extends ProjectRemoval {
  constructor(@Inject(TransactionRunner) private readonly runner: TransactionRunner) {
    super();
  }

  private get db(): DbClient {
    return this.runner.current();
  }

  async find(projectId: string): Promise<RemovableProject | null> {
    if (!isUuid(projectId)) return null;
    return this.db.project.findUnique({ where: { id: projectId }, select: { id: true, code: true, name: true } });
  }

  async countsOf(projectId: string): Promise<{ readonly members: number }> {
    return { members: await this.db.projectMember.count({ where: { projectId } }) };
  }

  async purge(projectId: string): Promise<{ readonly storageKeys: string[] }> {
    const where = { projectId };
    const image = await this.db.projectImage.findUnique({ where, select: { bannerKey: true, thumbnailKey: true } });
    await this.db.projectMember.deleteMany({ where });
    await this.db.locationValue.deleteMany({ where });
    await this.db.referenceSet.deleteMany({ where });
    await this.db.projectImage.deleteMany({ where });
    await this.db.project.delete({ where: { id: projectId } });
    return { storageKeys: image === null ? [] : [image.bannerKey, image.thumbnailKey] };
  }
}
