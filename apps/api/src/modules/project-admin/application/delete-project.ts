import { Inject, Injectable } from '@nestjs/common';
import type { ProjectDeletePreview } from '@innovo/contracts';
import { CLOCK, type Clock } from '../../../platform/clock';
import { ProjectBusyError, ProjectToDeleteNotFoundError, deletionRecord, type DeletedProject } from '../domain';
import {
  AFTER_DELETION,
  DELETION_AUDIT,
  PURGE_TRANSACTION,
  type AfterDeletion,
  type DeletionAudit,
  type PurgeTransaction,
} from './ports';
import { ProjectParts } from './project-parts';

async function requireProject(parts: ProjectParts, projectId: string): Promise<DeletedProject> {
  const project = await parts.find(projectId);
  if (project === null) throw new ProjectToDeleteNotFoundError(projectId);
  return project;
}

/** GET /projects/{projectId}/delete/preview (admin): what a delete would remove, so the dialog can say it. */
@Injectable()
export class PreviewProjectDeletion {
  constructor(@Inject(ProjectParts) private readonly parts: ProjectParts) {}

  async execute(projectId: string): Promise<ProjectDeletePreview> {
    const project = await requireProject(this.parts, projectId);
    return this.parts.countsOf(project.id);
  }
}

/**
 * DELETE /projects/{projectId} (admin): the project and everything of it, in ONE transaction; refused while a sync of
 * the project runs. The audit log keeps a `project.deleted` entry (code, name, counts). After the commit the stored
 * bytes are removed (best effort) and the KPI read models rebuilt.
 */
@Injectable()
export class DeleteProject {
  constructor(
    @Inject(ProjectParts) private readonly parts: ProjectParts,
    @Inject(PURGE_TRANSACTION) private readonly transaction: PurgeTransaction,
    @Inject(DELETION_AUDIT) private readonly audit: DeletionAudit,
    @Inject(AFTER_DELETION) private readonly after: AfterDeletion,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, actorId: string): Promise<void> {
    const storageKeys = await this.transaction.run(async () => {
      const project = await requireProject(this.parts, projectId);
      if (await this.parts.isSyncRunning(project.id)) throw new ProjectBusyError(project.code);
      const counts = await this.parts.countsOf(project.id);
      const keys = await this.parts.purge(project);
      const after = deletionRecord(project, counts, this.clock.now());
      await this.audit.recordDeleted({ actorId, projectId: project.id, after });
      return keys;
    });
    await this.after.removeStoredBytes(storageKeys);
    await this.after.refreshReadModels();
  }
}
