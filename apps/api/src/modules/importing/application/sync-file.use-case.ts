import { randomUUID, createHash } from 'node:crypto';
import type { FileRejectCode } from '@innovo/contracts';
import { LEGACY_PROFILES } from '@innovo/importer';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { RegisterUpload } from '../../integrations/sharepoint';
import { isPlaceholderProjectCode } from '@innovo/domain';
import { NewProjectNeedsAdminError, ProjectNotFoundError, SyncInProgressError } from '../domain/errors';
import { causeOf, failedRunMessage, failureLogLine, type FailureCause } from './failure-cause';
import { assertNotSwitched, checkLegacyParse } from './legacy-checks';
import type { ParsedFile } from './parse-file';
import {
  FILE_REPOSITORY,
  IMPORT_UNIT_OF_WORK,
  PROJECTS_DIRECTORY,
  PROJECT_VISIBILITY,
  RUN_REPOSITORY,
  type Actor,
  type FileRepository,
  type ProjectRef,
  type ProjectVisibility,
  type ProjectsDirectory,
  type RunRepository,
  type RunWrite,
  type UnitOfWork,
} from './ports';
import { refusePlaceholderCode } from './placeholder-code';
import { fileWriteOf, runView, type RunContext } from './run-context';
import { RunApplier, type RunResult } from './run-applier';
import { RunEvents } from './run-events';
import { ZERO_COUNTS } from './run-records';
import type { SyncOutcome, SyncRequest } from './sync-request';
import { WORKBOOK_READER, type WorkbookReader } from './workbook-jobs';

const sha256Of = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/**
 * Reads one file version and applies it (docs/02 section 6): idempotence check, parse with packages/importer, project by
 * Project Code (C4), access check, then the transactional RunApplier. A rejected or failed file never replaces the last
 * good data. One path for uploads, SharePoint versions, manual re-syncs and legacy uploads.
 */
@Injectable()
export class SyncFile {
  private readonly logger = new Logger('SyncFile');

  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(PROJECT_VISIBILITY) private readonly visibility: ProjectVisibility,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
    @Inject(IMPORT_UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(RunApplier) private readonly applier: RunApplier,
    @Inject(RunEvents) private readonly events: RunEvents,
    @Inject(RegisterUpload) private readonly keep: RegisterUpload,
    @Inject(WORKBOOK_READER) private readonly reader: WorkbookReader,
  ) {}

  async execute(req: SyncRequest): Promise<SyncOutcome> {
    const sha256 = sha256Of(req.bytes);
    const reused = await this.reuse(req, sha256);
    if (reused !== null) return reused;
    const fileId = randomUUID();
    const target = await this.target(req);
    const parsed = refusePlaceholderCode(await this.parse(req, fileId, target), req.origin);
    const project = target ?? (await this.byCode(parsed));
    this.assertAccess(req.actor, project, parsed);
    await this.assertVisible(req.actor, project);
    if (parsed.rejection !== null) return this.reject(req, { fileId, sha256, parsed, project });
    return this.apply(req, { fileId, sha256, parsed, project });
  }

  /** The same bytes as the current file: the previous run is the answer, nothing is read again. */
  private async reuse(req: SyncRequest, sha256: string): Promise<SyncOutcome | null> {
    if (req.dryRun || req.force || req.legacy !== null) return null;
    const file = await this.files.findActiveBySha('UNIFIED', sha256);
    if (file === null || file.projectId === null || file.lastSyncRunId === null) return null;
    if (req.projectId !== null && file.projectId !== req.projectId) return null;
    if (!(await this.canSee(req.actor, file.projectId))) return null;
    const run = await this.runs.findAny(file.lastSyncRunId);
    return run === null ? null : { run, reused: true, rejection: null };
  }

  private async target(req: SyncRequest): Promise<ProjectRef | null> {
    if (req.projectId === null) return null;
    const project = await this.projects.findById(req.projectId);
    if (project === null) throw new ProjectNotFoundError(req.projectId);
    return project;
  }

  private async parse(req: SyncRequest, fileId: string, target: ProjectRef | null): Promise<ParsedFile> {
    if (req.legacy === null) {
      const options = { reportDate: this.clock.today(), expectedProjectCode: target?.code ?? null, expectedLogType: req.logType };
      return this.reader.read('unified', { bytes: req.bytes, options });
    }
    if (target === null) throw new ProjectNotFoundError('(none)');
    // A switched log refuses legacy uploads before anything else (409), whatever the file looks like.
    const { legacy } = req;
    const log = req.logType ?? legacy.mapping?.logType ?? LEGACY_PROFILES.find((p) => p.id === legacy.profileId)?.logType ?? null;
    if (log !== null) assertNotSwitched((await this.files.activeUnified(target.id, log)).length > 0);
    if (legacy.mapping !== null) {
      return this.reader.read('legacyMapping', { bytes: req.bytes, mapping: legacy.mapping, projectCode: target.code, sourceFileId: fileId });
    }
    const parsed = await this.reader.read('legacy', { bytes: req.bytes, profileId: legacy.profileId ?? '', sourceFileId: fileId });
    return checkLegacyParse(parsed, req.logType, legacy.profileId ?? '', target);
  }

  private async byCode(parsed: ParsedFile): Promise<ProjectRef | null> {
    const code = parsed.project?.code;
    return code === undefined || code === null || isPlaceholderProjectCode(code) ? null : this.projects.findByCode(code);
  }

  /** An unknown Project Code creates a project, which only an admin (or the SharePoint sync) may do (dry runs included). */
  private assertAccess(actor: Actor, project: ProjectRef | null, parsed: ParsedFile): void {
    if (project === null && parsed.rejection === null && actor.userId !== null && !actor.isAdmin) {
      throw new NewProjectNeedsAdminError();
    }
  }

  /** A project the caller cannot see answers like one that does not exist (never 403). */
  private async assertVisible(actor: Actor, project: ProjectRef | null): Promise<void> {
    if (project !== null && !(await this.canSee(actor, project.id))) throw new ProjectNotFoundError(project.code);
  }

  private async canSee(actor: Actor, projectId: string): Promise<boolean> {
    return actor.userId === null || this.visibility.canSee(actor, projectId);
  }

  private async apply(req: SyncRequest, found: Found): Promise<SyncOutcome> {
    const stored = req.dryRun ? null : await this.keep.execute(req.bytes);
    const ctx = this.context(req, found, stored?.sourceFileRef ?? null);
    let result: RunResult;
    try {
      result = await this.uow.run(() => this.applier.execute(ctx));
    } catch (error) {
      if (!(error instanceof SyncInProgressError)) await this.recordFailureQuietly(ctx, this.logFailure(ctx, error));
      throw error;
    }
    await result.afterCommit();
    await this.events.announce(result.write);
    return { run: runView(result.write), reused: false, rejection: null };
  }

  private context(req: SyncRequest, found: Found, storageKey: string | null): RunContext {
    const now = this.clock.now();
    return {
      actor: req.actor,
      trigger: req.trigger,
      origin: req.origin,
      dryRun: req.dryRun,
      fileId: found.fileId,
      runId: randomUUID(),
      fileName: req.fileName,
      sha256: found.sha256,
      sizeBytes: req.bytes.byteLength,
      storageKey,
      sharepoint: req.sharepoint,
      parsed: found.parsed,
      project: found.project,
      replacesFileId: req.legacy?.replacesFileId ?? null,
      now,
      retireLegacy: false,
      confirmed: false,
      startedAt: now,
      createdProject: req.createdProject === true,
      ownUpload: req.ownUpload === true,
      failIfBusy: req.failIfBusy,
      createdBy: req.actor.userId,
    };
  }

  /** A refused file: recorded (an upload only when its project is known), announced, never applied. */
  private async reject(req: SyncRequest, found: Found): Promise<SyncOutcome> {
    const { parsed } = found;
    const project = found.project ?? (await this.projectOfItem(req));
    const rejection = parsed.rejection;
    if (rejection === null) throw new TypeError('reject() needs a rejection');
    const ctx = this.context(req, found, null);
    const write = this.rejectedWrite(ctx, project, { code: rejection.code, message: rejection.message });
    // Nobody waits for the answer of a background sync: a file that names no project is kept for the admins to see.
    const unmatched = project === null && req.origin === 'SHAREPOINT';
    if (unmatched && !req.dryRun) {
      this.logger.warn(`"${req.sharepoint?.path ?? req.fileName}" was refused and belongs to no known project: ${rejection.code}: ${rejection.message}`);
    }
    if ((project !== null || unmatched) && !req.dryRun) {
      await this.uow.run(async () => {
        await this.files.save(fileWriteOf({ ...ctx, storageKey: null }, project, 'REJECTED'));
        await this.runs.save(write);
      });
    }
    await this.events.announce(write);
    return { run: runView(write), reused: false, rejection: { code: rejection.code, message: rejection.message } };
  }

  /** A new version of a log whose Project Code cannot be read (or is the example code) is still that project's log. */
  private async projectOfItem(req: SyncRequest): Promise<ProjectRef | null> {
    const projectId = req.sharepoint === null ? null : (await this.files.newestOfItem(req.sharepoint.itemId))?.projectId;
    return projectId === undefined || projectId === null ? null : this.projects.findById(projectId);
  }

  /** The cause of a failed apply goes to the log (a rule at warn, a server fault at error with its stack). */
  private logFailure(ctx: RunContext, error: unknown): FailureCause {
    const cause = causeOf(error);
    const what = `Sync of "${ctx.fileName}" (project ${ctx.project?.code ?? '(new)'}, ${ctx.parsed.logType}, run ${ctx.runId})`;
    if (cause.fault) this.logger.error(failureLogLine(what, cause), error instanceof Error ? error.stack : undefined);
    else this.logger.warn(failureLogLine(what, cause));
    return cause;
  }

  /** Recording the failure must never hide the failure itself. */
  private async recordFailureQuietly(ctx: RunContext, cause: FailureCause): Promise<void> {
    try {
      await this.recordFailure(ctx, cause);
    } catch (secondary) {
      this.logger.error('The failed sync could not be recorded', secondary instanceof Error ? secondary.stack : String(secondary));
    }
  }

  /** The apply threw: the transaction rolled back (last good data stays); record a FAILED run for the sync status. */
  private async recordFailure(failed: RunContext, cause: FailureCause): Promise<void> {
    const ctx = await this.againFailed(failed);
    const project = ctx.project;
    const write = this.rejectedWrite(ctx, project, { code: 'FILE_UNREADABLE', message: failedRunMessage(cause) }, 'FAILED');
    if ((project !== null || ctx.origin === 'SHAREPOINT') && !ctx.dryRun) {
      await this.uow.run(async () => {
        await this.files.save(fileWriteOf({ ...ctx, storageKey: null }, project, 'REJECTED'));
        await this.runs.save(write);
      });
    }
    await this.events.announce(write);
  }

  /**
   * A SharePoint version that failed before is retried on every try and every daily listing: each new failure updates the
   * record of the earlier one (same file and run), so the failure stays visible without a new file row each time.
   */
  private async againFailed(ctx: RunContext): Promise<RunContext> {
    if (ctx.origin !== 'SHAREPOINT' || ctx.sharepoint === null || ctx.dryRun) return ctx;
    const earlier = await this.files.failedSharePointVersion(ctx.sharepoint.itemId, ctx.sharepoint.eTag);
    return earlier === null ? ctx : { ...ctx, fileId: earlier.fileId, runId: earlier.runId };
  }

  private rejectedWrite(
    ctx: RunContext,
    project: ProjectRef | null,
    reason: { readonly code: FileRejectCode; readonly message: string },
    status: 'REJECTED' | 'FAILED' = 'REJECTED',
  ): RunWrite {
    return {
      id: ctx.runId,
      fileId: ctx.fileId,
      projectId: project?.id ?? null,
      logType: ctx.parsed.logType,
      source: ctx.parsed.source,
      trigger: ctx.trigger,
      dryRun: ctx.dryRun,
      status,
      startedAt: ctx.startedAt,
      finishedAt: this.clock.now(),
      fileETag: ctx.sharepoint?.eTag ?? ctx.sha256,
      fileLastModifiedAt: ctx.now,
      templateVersion: ctx.parsed.templateVersion,
      counts: ZERO_COUNTS,
      rejectReason: reason,
      fileWarnings: ctx.parsed.fileWarnings,
      createdProject: false,
      createdBy: ctx.createdBy,
      holds: [],
      holdDecision: 'CONFIRMED',
      warnings: [],
      skipped: [],
    };
  }

}

interface Found {
  readonly fileId: string;
  readonly sha256: string;
  readonly parsed: ParsedFile;
  readonly project: ProjectRef | null;
}
