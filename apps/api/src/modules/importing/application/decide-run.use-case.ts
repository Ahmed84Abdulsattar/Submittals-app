import { Inject, Injectable } from '@nestjs/common';
import type { SyncRun } from '@innovo/contracts';
import { CLOCK, type Clock } from '../../../platform/clock';
import { SOURCE_FILES, type SourceFilesPort } from '../../integrations/sharepoint';
import {
  NotPermittedError,
  ProjectNotFoundError,
  SourceCopyMissingError,
  SyncRunNotFoundError,
  SyncRunNotHeldError,
} from '../domain/errors';
import { isApplied } from '../domain/run-status';
import { parseStoredFile } from './parse-stored';
import {
  FILE_REPOSITORY,
  IMPORT_AUDIT,
  IMPORT_UNIT_OF_WORK,
  LEGACY_MAPPINGS,
  PROJECTS_DIRECTORY,
  RUN_REPOSITORY,
  type Actor,
  type FileRepository,
  type ImportAudit,
  type LegacyMappings,
  type ProjectRef,
  type ProjectsDirectory,
  type RunRepository,
  type StoredFile,
  type UnitOfWork,
} from './ports';
import { runView, type RunContext } from './run-context';
import { RunApplier } from './run-applier';
import { RunEvents } from './run-events';
import { WORKBOOK_READER, type WorkbookReader } from './workbook-jobs';

/**
 * Confirm or reject a held run (ADR-0008 A1/A3, ADR-0011). Confirming reads the held file version again from its kept
 * copy and applies it as parsed; a LEGACY_SWITCH confirmation also retires the legacy rows. Both are idempotent.
 */
@Injectable()
export class DecideRun {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
    @Inject(IMPORT_UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(SOURCE_FILES) private readonly sources: SourceFilesPort,
    @Inject(RunApplier) private readonly applier: RunApplier,
    @Inject(RunEvents) private readonly events: RunEvents,
    @Inject(IMPORT_AUDIT) private readonly audit: ImportAudit,
    @Inject(LEGACY_MAPPINGS) private readonly mappings: LegacyMappings,
    @Inject(WORKBOOK_READER) private readonly reader: WorkbookReader,
  ) {}

  async confirm(actor: Actor, projectId: string, runId: string): Promise<SyncRun> {
    const run = await this.held(projectId, runId);
    if (isApplied(run.status)) return run;
    if (run.status !== 'NEEDS_CONFIRMATION') throw new SyncRunNotHeldError(run.status, 'confirmed');
    requireDecisionPermission(actor, run);
    const project = await this.project(projectId);
    const file = await this.fileOf(run);
    const ctx = await this.context({ actor, run, file, project });
    const result = await this.uow.run(async () => {
      const applied = await this.applier.execute(ctx);
      await this.auditConfirmation(actor, run, applied.write.counts.removed);
      return applied;
    });
    await result.afterCommit();
    await this.events.announce(result.write);
    return runView(result.write);
  }

  async reject(actor: Actor, projectId: string, runId: string): Promise<SyncRun> {
    const run = await this.held(projectId, runId);
    if (run.status === 'DISCARDED') return run;
    if (run.status !== 'NEEDS_CONFIRMATION') throw new SyncRunNotHeldError(run.status, 'rejected');
    requireDecisionPermission(actor, run);
    const at = this.clock.now();
    await this.uow.run(async () => {
      await this.runs.discard(run.id, at);
      await this.audit.record({ projectId, actorId: actor.userId, action: 'sync.hold.rejected', runId: run.id, detail: { holds: run.holds.map((h) => h.code).join(',') } });
    });
    return { ...run, status: 'DISCARDED', finishedAt: at.toISOString() };
  }

  private async auditConfirmation(actor: Actor, run: SyncRun, removed: number): Promise<void> {
    const projectId = run.projectId;
    if (projectId === null) return;
    const holds = run.holds.map((h) => h.code).join(',');
    await this.audit.record({ projectId, actorId: actor.userId, action: 'sync.hold.confirmed', runId: run.id, detail: { holds, removed } });
    const retired = run.holds.find((h) => h.code === 'LEGACY_SWITCH')?.legacyRowsToRetire;
    if (retired !== undefined) {
      await this.audit.record({ projectId, actorId: actor.userId, action: 'legacy.switched', runId: run.id, detail: { logType: run.logType, legacyRowsRetired: retired } });
    }
  }

  private async held(projectId: string, runId: string): Promise<SyncRun> {
    const run = await this.runs.find(projectId, runId);
    if (run === null) throw new SyncRunNotFoundError(runId);
    return run;
  }

  private async project(projectId: string): Promise<ProjectRef> {
    const project = await this.projects.findById(projectId);
    if (project === null) throw new ProjectNotFoundError(projectId);
    return project;
  }

  private async fileOf(run: SyncRun): Promise<StoredFile> {
    const file = await this.files.get(run.fileId);
    if (file === null || file.storageKey === null) throw new SourceCopyMissingError(file?.fileName ?? run.fileId);
    return file;
  }

  /** Reads the held copy again and builds the context of the confirmed run (same run id, same file id). */
  private async context(input: { actor: Actor; run: SyncRun; file: StoredFile; project: ProjectRef }): Promise<RunContext> {
    const { actor, run, file, project } = input;
    const bytes = await this.sources.download(file.storageKey ?? '');
    const now = this.clock.now();
    return {
      actor,
      trigger: run.trigger,
      origin: file.origin,
      dryRun: false,
      fileId: file.id,
      runId: run.id,
      fileName: file.fileName,
      sha256: file.sha256 ?? '',
      sizeBytes: bytes.byteLength,
      storageKey: file.storageKey,
      sharepoint:
        file.sharepointItemId === null
          ? null
          : { itemId: file.sharepointItemId, eTag: file.eTag ?? '', path: file.path, lastModifiedAt: file.lastModifiedAt },
      parsed: await parseStoredFile(file, run.logType, project, bytes, { mappings: this.mappings, today: this.clock.today(), reader: this.reader }),
      project,
      replacesFileId: file.replacesFileId,
      now,
      confirmed: true,
      retireLegacy: run.holds.some((h) => h.code === 'LEGACY_SWITCH'),
      startedAt: new Date(run.startedAt),
      createdProject: run.createdProject,
      ownUpload: false,
      failIfBusy: false,
      createdBy: actor.userId,
    };
  }
}

/** Deciding a held legacy run needs `legacy:import`; the switch to the unified file also needs `legacy:switch`. */
function requireDecisionPermission(actor: Actor, run: SyncRun): void {
  const needs: string[] = [];
  if (run.source === 'LEGACY') needs.push('legacy:import');
  if (run.holds.some((h) => h.code === 'LEGACY_SWITCH')) needs.push('legacy:switch');
  for (const permission of needs) {
    if (!actor.permissions.has(permission)) throw new NotPermittedError(permission);
  }
}
