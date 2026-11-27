import { Inject, Injectable } from '@nestjs/common';
import { ImportingProjectPurge } from '../../importing';
import { IssuesProjectPurge } from '../../issues';
import { LessonsProjectPurge } from '../../lessons';
import { ProjectRemoval } from '../../projects';
import { ReportingProjectPurge } from '../../reporting';
import { SubmittalsProjectPurge } from '../../submittals';
import type { DeletedProject, ProjectDeletionCounts } from '../domain';

/**
 * Everything of one project, spread over the modules that own it. Each module counts and purges ITS OWN data through
 * its public API. Purge order respects the foreign keys (all Restrict): submittal rows and their app data, snapshots,
 * then importing's files (rows point at them), then the project with its members, Lists and photo (whose bytes, like
 * the attachments and kept log files, are removed after the commit). Issues and lessons learned are company-wide (D46,
 * ADR-0017 B4): never deleted, their parts only clear the hidden project link (the SET NULL FK is the backstop).
 */
@Injectable()
export class ProjectParts {
  constructor(
    @Inject(ProjectRemoval) private readonly projects: ProjectRemoval,
    @Inject(ImportingProjectPurge) private readonly importing: ImportingProjectPurge,
    @Inject(SubmittalsProjectPurge) private readonly submittals: SubmittalsProjectPurge,
    @Inject(ReportingProjectPurge) private readonly reporting: ReportingProjectPurge,
    @Inject(IssuesProjectPurge) private readonly issues: IssuesProjectPurge,
    @Inject(LessonsProjectPurge) private readonly lessons: LessonsProjectPurge,
  ) {}

  find(projectId: string): Promise<DeletedProject | null> {
    return this.projects.find(projectId);
  }

  /** Inside a transaction: true when a sync runs; otherwise no sync of the project can start until it ends. */
  isSyncRunning(projectId: string): Promise<boolean> {
    return this.importing.isSyncRunning(projectId);
  }

  async countsOf(projectId: string): Promise<ProjectDeletionCounts> {
    const [files, rows, snapshots, members] = await Promise.all([
      this.importing.countsOf(projectId),
      this.submittals.countsOf(projectId),
      this.reporting.countsOf(projectId),
      this.projects.countsOf(projectId),
    ]);
    return { ...files, ...rows, ...snapshots, ...members };
  }

  /** Deletes every part; returns the storage keys of the bytes to remove after the commit. */
  async purge(project: DeletedProject): Promise<string[]> {
    const rows = await this.submittals.purge(project.id);
    await this.reporting.purge(project.id);
    await this.issues.purge(project.id);
    await this.lessons.purge(project.id);
    const files = await this.importing.purge({ id: project.id, code: project.code });
    const own = await this.projects.purge(project.id);
    return [...rows.storageKeys, ...files.storageKeys, ...own.storageKeys];
  }
}
