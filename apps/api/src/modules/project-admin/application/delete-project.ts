import { Inject, Injectable } from '@nestjs/common';
import type { ProjectDeletePreview } from '@innovo/contracts';
import { CLOCK, type Clock } from '../../../platform/clock';
import { AUDIT_TRAIL, UNIT_OF_WORK, type AuditTrail, type UnitOfWork } from '../../../platform/persistence';
import { ProjectBusyError, ProjectToDeleteNotFoundError, deletionRecord, type DeletedProject } from '../domain';
import { AFTER_DELETION, type AfterDeletion } from './ports';
import { ProjectParts } from './project-parts';

/** A project with a few thousand rows and their app data; above the default 60 s of a unit of work. */
export const PURGE_TIMEOUT_MS = 120_000;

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
 * the project runs. Every module's purge joins that transaction; the append-only corrections and month snapshots accept
 * a DELETE only through their purge functions (migration 20261119110000_purge_guard). The audit log keeps a
 * `project.deleted` entry (code, name, counts; audit rows are never deleted). After the commit the stored bytes are
 * removed (best effort) and the KPI read models rebuilt.
 */
@Injectable()
export class DeleteProject {
  constructor(
    @Inject(ProjectParts) private readonly parts: ProjectParts,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(AUDIT_TRAIL) private readonly audit: AuditTrail,
    @Inject(AFTER_DELETION) private readonly after: AfterDeletion,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, actorId: string): Promise<void> {
    const storageKeys = await this.unitOfWork.run(async () => {
      const project = await requireProject(this.parts, projectId);
      if (await this.parts.isSyncRunning(project.id)) throw new ProjectBusyError(project.code);
      const counts = await this.parts.countsOf(project.id);
      const keys = await this.parts.purge(project);
      const after = deletionRecord(project, counts, this.clock.now());
      const id = project.id;
      await this.audit.record({ action: 'project.deleted', entityType: 'project', entityId: id, projectId: id, actorId, after });
      return keys;
    }, { timeoutMs: PURGE_TIMEOUT_MS });
    await this.after.removeStoredBytes(storageKeys);
  }
}
