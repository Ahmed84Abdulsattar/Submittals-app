import { Inject, Injectable } from '@nestjs/common';
import { planSync, promoteAccepted, reviewKeyOfRow, type ReviewDecision, type SyncPlan } from '@innovo/importer';
import { appliedStatus, fileStatusFor, type RunStatus } from '../domain/run-status';
import { ProjectArchivedError, SyncInProgressError } from '../domain/errors';
import {
  FILE_REPOSITORY,
  IMPORT_SETTINGS,
  PROJECTS_DIRECTORY,
  RUN_LOCK,
  RUN_REPOSITORY,
  SYNC_ROWS,
  type ApplyRowsResult,
  type FileRepository,
  type ImportSettings,
  type OldFormatCounts,
  type ProjectRef,
  type ProjectsDirectory,
  type RunLock,
  type RunRepository,
  type RunWrite,
  type StoredPlanRow,
  type SyncRows,
} from './ports';
import { REVIEW_ROWS, type ReviewRowWrite, type ReviewRows, type StoredDecision } from './review-ports';
import { fileWriteOf, lastSavedOf, type RunContext } from './run-context';
import { countsOf, holdsOf, skippedWrites, warningWrites, type CorrectionOutcome } from './run-records';

/** What the file does to the stored rows, and the old-format data it meets (zero once the log uses the current template). */
type Plan = SyncPlan<StoredPlanRow> & { readonly oldFormat: OldFormatCounts };

const NO_OLD_FORMAT: OldFormatCounts = { rows: 0, submittals: 0 };

/** The context of a run once the decisions on its review rows are known (accepted rows are already among the records). */
interface DecidedContext extends RunContext {
  readonly decisions: ReadonlyMap<string, StoredDecision>;
}

/** What a run leaves: the record, and the announcements to make once the transaction committed. */
export interface RunResult {
  readonly write: RunWrite;
  readonly afterCommit: () => Promise<void>;
}

/** Holds that stop the run: all of them, except that an uploader's own Import accepts all but the switch to the unified file. */
function blockingHolds(ctx: RunContext, plan: Plan): number {
  if (ctx.confirmed) return 0;
  return plan.holds.filter((h) => !ctx.ownUpload || h.code === 'LEGACY_SWITCH').length;
}

const nothing = (): Promise<void> => Promise.resolve();

/**
 * The transactional core of a run (docs/02 section 6, ADR-0007 section 7, ADR-0008): it must be called inside one unit of
 * work. Takes the lock of the project + log, diffs the file against the stored rows, and either reports it (dry run,
 * held) or applies it: rows, corrections, files, project header and the run record all commit together or not at all.
 */
@Injectable()
export class RunApplier {
  constructor(
    @Inject(RUN_LOCK) private readonly locks: RunLock,
    @Inject(PROJECTS_DIRECTORY) private readonly projects: ProjectsDirectory,
    @Inject(SYNC_ROWS) private readonly rows: SyncRows,
    @Inject(FILE_REPOSITORY) private readonly files: FileRepository,
    @Inject(RUN_REPOSITORY) private readonly runs: RunRepository,
    @Inject(IMPORT_SETTINGS) private readonly settings: ImportSettings,
    @Inject(REVIEW_ROWS) private readonly reviews: ReviewRows,
  ) {}

  async execute(input: RunContext): Promise<RunResult> {
    await this.lock(input);
    if (!input.dryRun && input.project?.status === 'ARCHIVED') throw new ProjectArchivedError(input.project.code);
    const ctx = await this.decided(input);
    const project = await this.ensureProject(ctx);
    const plan = await this.plan(ctx, project);
    if (ctx.dryRun) return { write: await this.report(ctx, project, plan, 'DRY_RUN'), afterCommit: nothing };
    if (blockingHolds(ctx, plan) > 0) {
      return { write: await this.report(ctx, project, plan, 'NEEDS_CONFIRMATION'), afterCommit: nothing };
    }
    return this.commit(ctx, requireProject(project), plan);
  }

  /** D33: decisions already taken on the same Ref + Rev + values; accepted rows join the records, the rest stay out. */
  private async decided(ctx: RunContext): Promise<DecidedContext> {
    const { parsed } = ctx;
    if (parsed.review.length === 0 || ctx.project === null) return { ...ctx, decisions: new Map() };
    const decisions = await this.reviews.decisionsFor(ctx.project.id, parsed.logType);
    const plain = new Map<string, ReviewDecision>([...decisions].map(([key, d]) => [key, d.decision]));
    return { ...ctx, decisions, parsed: { ...parsed, records: promoteAccepted(parsed.records, parsed.review, plain) } };
  }

  private async lock(ctx: RunContext): Promise<void> {
    const key = `${ctx.project?.id ?? ctx.parsed.project?.code ?? ctx.fileId}:${ctx.parsed.logType}`;
    if (!ctx.failIfBusy) return this.locks.acquire(key);
    if (!(await this.locks.tryAcquire(key))) throw new SyncInProgressError();
  }

  /** An unknown Project Code starts a project (of an upload: admins only); a dry run creates nothing. */
  private async ensureProject(ctx: DecidedContext): Promise<ProjectRef | null> {
    if (ctx.project !== null || ctx.dryRun) return ctx.project;
    const { project: header, lists, templateVersion } = ctx.parsed;
    const code = header?.code ?? ctx.fileId;
    return this.projects.registerFromFile({ code, header, lists, templateVersion, fromSharePoint: ctx.origin === 'SHAREPOINT' });
  }

  private async plan(ctx: DecidedContext, project: ProjectRef | null): Promise<Plan> {
    const { parsed } = ctx;
    const unified = parsed.source === 'UNIFIED';
    const previous =
      project === null
        ? []
        : await this.rows.loadForPlan({
            projectId: project.id,
            logType: parsed.logType,
            source: parsed.source,
            sourceFileId: unified ? null : ctx.replacesFileId,
          });
    const oldFormat = unified && project !== null ? await this.rows.countLiveLegacy(project.id, parsed.logType) : NO_OLD_FORMAT;
    return { ...planSync(previous, parsed, { thresholds: this.settings, legacyLive: oldFormat.rows }), oldFormat };
  }

  /** A dry run or a held run: reported, nothing applied. The project may not exist yet (dry run of an unknown code). */
  private async report(ctx: DecidedContext, project: ProjectRef | null, plan: Plan, status: RunStatus): Promise<RunWrite> {
    const write = this.runWrite(ctx, project, status, countsOf(ctx.parsed, plan, 0, plan.oldFormat), holdsOf(plan), null);
    if (project === null) return write;
    if (status === 'NEEDS_CONFIRMATION') {
      await this.runs.discardHeld(project.id, ctx.parsed.logType, ctx.parsed.source, ctx.runId, ctx.now);
    }
    await this.files.save(fileWriteOf(ctx, project, fileStatusFor(status)));
    await this.runs.save(write);
    return write;
  }

  /** Applies the plan: rows, corrections, the file becomes the current one, the project header follows. */
  private async commit(ctx: DecidedContext, project: ProjectRef, plan: Plan): Promise<RunResult> {
    const { parsed } = ctx;
    await this.runs.discardHeld(project.id, parsed.logType, parsed.source, ctx.runId, ctx.now);
    // The previous file leaves first: one ACTIVE unified file per project + log (partial unique index).
    await this.leaveService(ctx, project);
    await this.files.save(fileWriteOf(ctx, project, 'ACTIVE'));
    // The file's header and Lists first: the rows' computed columns (discipline, group) are derived from the stored Lists.
    if (parsed.source === 'UNIFIED') {
      await this.projects.applyImported(project.id, { header: parsed.project, lists: parsed.lists, templateVersion: parsed.templateVersion, at: ctx.now });
    }
    const result = await this.rows.apply({
      projectId: project.id,
      logType: parsed.logType,
      source: parsed.source,
      sourceFileId: parsed.source === 'LEGACY' ? ctx.replacesFileId : null,
      syncRunId: ctx.runId,
      fileId: ctx.fileId,
      sheet: parsed.sheet,
      records: parsed.records,
      retireLegacy: ctx.retireLegacy,
      at: ctx.now,
    });
    if (ctx.origin === 'SHAREPOINT' && project.status === 'PENDING') await this.projects.activateFromSharePoint(project.id);
    const counts = countsOf(parsed, plan, result.conflicts.length, plan.oldFormat, correctionsOf(result));
    const write = this.runWrite(ctx, project, appliedStatus(counts), counts, [], result);
    await this.runs.save(write);
    return { write, afterCommit: result.afterCommit };
  }

  /** The file this one replaces stops being current: the previous unified file, a replaced legacy file, retired legacy files. */
  private async leaveService(ctx: DecidedContext, project: ProjectRef): Promise<void> {
    const { parsed } = ctx;
    const sameLog = (await this.files.ofLog(project.id, parsed.logType)).filter((f) => f.id !== ctx.fileId);
    const leaving = sameLog.filter(
      (f) =>
        f.id === ctx.replacesFileId ||
        (parsed.source === 'UNIFIED' && f.source === 'UNIFIED' && f.status === 'ACTIVE') ||
        (ctx.retireLegacy && f.source === 'LEGACY' && f.status === 'ACTIVE'),
    );
    if (leaving.length > 0) await this.files.setStatus(leaving.map((f) => f.id), 'SUPERSEDED');
  }

  private runWrite(
    ctx: DecidedContext,
    project: ProjectRef | null,
    status: RunStatus,
    counts: RunWrite['counts'],
    holds: RunWrite['holds'],
    result: ApplyRowsResult | null,
  ): RunWrite {
    const { parsed } = ctx;
    return {
      id: ctx.runId,
      fileId: ctx.fileId,
      projectId: project?.id ?? null,
      logType: parsed.logType,
      source: parsed.source,
      trigger: ctx.trigger,
      dryRun: ctx.dryRun,
      status,
      startedAt: ctx.startedAt,
      finishedAt: ctx.now,
      fileETag: ctx.sharepoint?.eTag ?? ctx.sha256,
      fileLastModifiedAt: lastSavedOf(ctx),
      templateVersion: parsed.templateVersion,
      counts,
      rejectReason: null,
      fileWarnings: parsed.fileWarnings,
      createdProject: ctx.createdProject || ctx.project === null,
      createdBy: ctx.createdBy,
      holds,
      holdDecision: status === 'NEEDS_CONFIRMATION' ? 'PENDING' : 'CONFIRMED',
      warnings: warningWrites(parsed, result),
      skipped: skippedWrites(parsed),
      review: reviewWrites(ctx),
    };
  }
}

/** The review rows of the file with the decision each already has (PENDING for a new one). */
function reviewWrites(ctx: DecidedContext): ReviewRowWrite[] {
  const { parsed } = ctx;
  return parsed.review.map((r) => {
    const stored = ctx.decisions.get(reviewKeyOfRow(r));
    return {
      sheet: parsed.sheet, rowNumber: Math.max(1, r.row), ref: r.ref, rev: r.rev, missing: [...r.missing], data: r.data, hash: r.hash,
      decision: stored?.decision ?? 'PENDING', decidedBy: stored?.decidedBy ?? null, decidedAt: stored?.decidedAt ?? null,
    };
  });
}

const correctionsOf = (r: ApplyRowsResult): CorrectionOutcome => ({
  correctionsResolved: r.correctionsResolved,
  correctionsInConflict: r.correctionsInConflict,
});

/** A project always exists once a run is applied: it was found, or created by `ensureProject` (never for a dry run). */
function requireProject(project: ProjectRef | null): ProjectRef {
  if (project === null) throw new TypeError('A run is applied only after its project exists');
  return project;
}
